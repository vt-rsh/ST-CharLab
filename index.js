const FIELD = 'charlab';
const THEME_STORAGE_KEY = 'charlab:theme';
const DEFAULT_SECTIONS = [
    { name: 'The main', fields: ['Name', 'Birthday', 'Age', 'Gender'] },
    { name: 'Appearance', fields: ['Height', 'Hair', 'Skin', 'Face', 'Body', 'Eye color', 'Features', 'Accessories', 'Clothing'] },
    { name: 'Movement', fields: [] },
    { name: 'Voice', fields: [] },
    { name: 'Speech', fields: [] },
    { name: 'Behavior', fields: ['Personality', 'Alone', 'In public', 'Likes', 'Dislikes', 'Petty Habits', 'Phobias', 'Reaction to touch', 'Everyday personality traits'] },
    { name: 'Sexual Behavior', fields: ['Genitals', 'Role', 'Sexual Style', 'Preferences (Kinks)', 'Aftercare'] },
    { name: 'Biography', fields: [] },
];

const clone = value => JSON.parse(JSON.stringify(value));
const getContext = () => window.SillyTavern?.getContext?.() ?? {};
let launcherObserver;
let delegatedClickInstalled = false;
let lastFocus = null;

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
}

function getCurrentCharacter() {
    const context = getContext();
    const id = Number(context.characterId);
    return Number.isInteger(id) && id >= 0 ? context.characters?.[id] ?? null : null;
}

function getDraftKey(character) {
    const context = getContext();
    const id = Number(context.characterId);
    if (!character || !Number.isInteger(id) || id < 0) return null;
    return `charlab:draft:${id}:${character.avatar || character.name || 'character'}`;
}

function readDraft(character) {
    const key = getDraftKey(character);
    if (!key) return null;
    try {
        const value = localStorage.getItem(key);
        return value ? JSON.parse(value) : null;
    } catch (error) {
        console.warn('[CharLab] Could not read local draft:', error);
        return null;
    }
}

function writeDraft(character, value) {
    const key = getDraftKey(character);
    if (!key) return;
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
        console.warn('[CharLab] Could not autosave local draft:', error);
    }
}

function removeDraft(character) {
    const key = getDraftKey(character);
    if (!key) return;
    try { localStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
}

function readThemeSettings() {
    try {
        const value = localStorage.getItem(THEME_STORAGE_KEY);
        if (!value) return null;
        const parsed = JSON.parse(value);
        return {
            hue: Number.isFinite(Number(parsed?.hue)) ? Math.max(0, Math.min(359, Number(parsed.hue))) : 150,
            adaptive: Boolean(parsed?.adaptive),
        };
    } catch (error) {
        console.warn('[CharLab] Could not read theme settings:', error);
        return null;
    }
}

function writeThemeSettings(hue, adaptive) {
    try {
        localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({
            hue: Math.max(0, Math.min(359, Number(hue) || 0)),
            adaptive: Boolean(adaptive),
        }));
    } catch (error) {
        console.warn('[CharLab] Could not save theme settings:', error);
    }
}

function normalizeSections(raw) {
    const source = Array.isArray(raw) && raw.length ? raw : clone(DEFAULT_SECTIONS);
    return source.map(section => ({
        name: String(section?.name ?? 'Section'),
        value: String(section?.value ?? ''),
        active: Number.isInteger(section?.active) ? section.active : 0,
        fields: Array.isArray(section?.fields) ? section.fields.map(field => typeof field === 'string'
            ? { name: field, value: '' }
            : { name: String(field?.name ?? 'Field'), value: String(field?.value ?? '') }) : [],
    }));
}

function addLauncher() {
    const header = document.querySelector('#description_div > .flex-container.alignitemscenter');
    if (!header || header.querySelector('.charlab-launch')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'charlab-launch menu_button';
    button.title = 'Open CharLab';
    button.setAttribute('aria-label', 'Open CharLab');
    button.textContent = '🦋';
    header.append(button);
}

function buildDescription(sections) {
    const lines = ['About {{char}}:', ''];
    sections.forEach(section => {
        lines.push(section.name);
        if (section.fields.length) {
            section.fields.forEach(field => lines.push(`${field.name}: ${field.value ?? ''}`));
        } else if (section.value) {
            lines.push(section.value);
        }
        lines.push('');
    });
    return lines.join('\n').trimEnd();
}

function setExtensionDataOnForm(value) {
    const input = document.querySelector('#character_json_data');
    if (!input) return;
    let data = {};
    try { data = input.value ? JSON.parse(input.value) : {}; } catch { data = {}; }
    data.extensions ??= {};
    data.extensions[FIELD] = value;
    input.value = JSON.stringify(data);
}

function closeModal() {
    const modal = document.querySelector('.charlab-modal');
    modal?._charlabAvatarObserver?.disconnect?.();
    modal?.remove();
    lastFocus?.focus?.();
}

function openModal() {
    const character = getCurrentCharacter();
    const saved = character?.data?.extensions?.[FIELD] ?? null;
    const draft = readDraft(character);
    const source = draft?.sections ? draft : saved;
    const themeSettings = readThemeSettings();
    const sectionsState = normalizeSections(source?.sections);
    let selectedSection = Math.max(0, Math.min(Number(source?.selected) || 0, sectionsState.length - 1));

    closeModal();
    lastFocus = document.activeElement;
    const modal = document.createElement('section');
    modal.className = 'charlab-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'CharLab character editor');
    modal.innerHTML = `
      <div class="charlab-shell">
        <header class="charlab-top">
          <button class="charlab-avatar" type="button" title="Select character avatar" aria-label="Select character avatar"><img alt="Character avatar"></button>
          <div class="charlab-shortcuts">
            <button type="button" data-action="extended-description">Extended description</button>
            <button type="button" data-action="character-lorebook">Character lorebook</button>
          </div>
          <div class="charlab-theme">
            <button type="button" class="charlab-theme-toggle" aria-label="Theme settings" title="Theme settings">⚙</button>
            <div class="charlab-theme-controls" hidden>
              <label class="charlab-hue-label" for="charlab-hue">Accent hue</label>
              <input id="charlab-hue" class="charlab-hue" type="range" min="0" max="359" value="150" aria-label="Accent hue">
              <label class="charlab-adaptive-label"><input class="charlab-adaptive" type="checkbox"> Adaptive theme</label>
            </div>
          </div>
          <button class="charlab-close" type="button" aria-label="Close CharLab" title="Close">×</button>
        </header>
        <main class="charlab-body">
          <aside class="charlab-nav">
            <button class="charlab-add-section" type="button">＋ Add section</button>
            <div class="charlab-sections" aria-label="Character sections"></div>
          </aside>
          <section class="charlab-fields">
            <div class="charlab-field-list" aria-label="Section fields"></div>
          </section>
        </main>
        <footer class="charlab-footer">
          <span class="charlab-status" aria-live="polite">Draft autosaves while you work.</span>
          <button class="charlab-save" type="button">Save to character description</button>
        </footer>
      </div>`;
    document.body.append(modal);

    const avatarImage = modal.querySelector('.charlab-avatar img');
    const initialAvatar = character?.avatar ? `/characters/${encodeURIComponent(character.avatar)}` : 'img/ai4.png';
    avatarImage.src = initialAvatar;

    // SillyTavern updates its native avatar preview after the crop step. Mirror that
    // preview in CharLab so the modal reflects the avatar selected during this session.
    const nativeAvatarPreview = document.querySelector('#avatar_load_preview');
    const syncAvatarPreview = () => {
        if (!modal.isConnected || !nativeAvatarPreview) return;
        const previewSource = nativeAvatarPreview.currentSrc || nativeAvatarPreview.getAttribute('src');
        if (previewSource && avatarImage.src !== previewSource) avatarImage.src = previewSource;
    };
    if (nativeAvatarPreview) {
        const avatarObserver = new MutationObserver(syncAvatarPreview);
        avatarObserver.observe(nativeAvatarPreview, { attributes: true, attributeFilter: ['src'] });
        nativeAvatarPreview.addEventListener('load', syncAvatarPreview);
        modal._charlabAvatarObserver = avatarObserver;
        modal.querySelector('.charlab-avatar').addEventListener('click', () => {
            // Wait for the native file/crop workflow to finish before syncing its preview.
            const input = document.querySelector('#add_avatar_button');
            input?.click();
            window.setTimeout(syncAvatarPreview, 0);
        });
    } else {
        modal.querySelector('.charlab-avatar').addEventListener('click', () => document.querySelector('#add_avatar_button')?.click());
    }
    const sectionList = modal.querySelector('.charlab-sections');
    const fieldList = modal.querySelector('.charlab-field-list');
    const status = modal.querySelector('.charlab-status');

    function persistDraft() {
        writeDraft(character, {
            sections: clone(sectionsState),
            selected: Math.max(0, selectedSection),
            hue: Number(hue.value),
            adaptive: adaptive.checked,
            updatedAt: Date.now(),
        });
        status.textContent = 'Draft autosaved automatically. Press Save to update the character description.';
    }

    function renameItem(button, getItem, onCommit) {
        const item = getItem();
        if (!item || button.querySelector('input')) return;
        const original = item.name;
        const input = document.createElement('input');
        input.className = 'charlab-rename-input';
        input.type = 'text';
        input.maxLength = 100;
        input.value = original;
        input.setAttribute('aria-label', 'Rename item');
        button.textContent = '';
        button.append(input);
        input.focus();
        input.select();
        let finished = false;
        const finish = commit => {
            if (finished) return;
            finished = true;
            const name = input.value.trim();
            if (commit && name) onCommit(name);
            persistDraft();
            render();
        };
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') { event.preventDefault(); finish(true); }
            if (event.key === 'Escape') { event.preventDefault(); finish(false); }
        });
        input.addEventListener('blur', () => finish(true));
    }

    function render() {
        sectionList.innerHTML = sectionsState.map((section, index) => `
          <div class="charlab-section-row">
            <button type="button" class="charlab-section ${index === selectedSection ? 'selected' : ''}" data-index="${index}" title="Double-click to rename">${escapeHtml(section.name)}</button>
            <button type="button" class="charlab-remove" data-kind="section" data-index="${index}" aria-label="Delete ${escapeHtml(section.name)}" title="Delete section">×</button>
          </div>`).join('');

        const section = sectionsState[selectedSection];
        if (!section) {
            fieldList.innerHTML = '<p class="charlab-empty">Add a section to begin.</p>';
            return;
        }
        const fieldRows = section.fields.map((field, index) => `
          <div class="charlab-field-row">
            <button type="button" class="charlab-field ${index === section.active ? 'selected' : ''}" data-index="${index}" title="Double-click to rename">${escapeHtml(field.name)}</button>
            <button type="button" class="charlab-remove" data-kind="field" data-index="${index}" aria-label="Delete ${escapeHtml(field.name)}" title="Delete characteristic">×</button>
          </div>`).join('');
        const activeField = section.fields[section.active];
        const editorMarkup = activeField
            ? `<label class="charlab-editor-label" for="charlab-editor">${escapeHtml(activeField.name)}</label><textarea id="charlab-editor" class="charlab-editor" placeholder="Enter ${escapeHtml(activeField.name.toLowerCase())}..."></textarea>`
            : `<label class="charlab-editor-label" for="charlab-section-editor">${escapeHtml(section.name)} notes</label><textarea id="charlab-section-editor" class="charlab-editor" placeholder="Enter information for this section..."></textarea>`;
        fieldList.innerHTML = `<div class="charlab-field-strip" aria-label="Characteristics">${fieldRows}<button type="button" class="charlab-add-field" aria-label="Add characteristic" title="Add characteristic">＋</button></div>${editorMarkup}`;
        const editor = fieldList.querySelector('textarea');
        editor.value = activeField ? activeField.value : section.value;
        editor.addEventListener('input', () => {
            if (activeField) activeField.value = editor.value;
            else section.value = editor.value;
            persistDraft();
        });
    }

    const hue = modal.querySelector('.charlab-hue');
    const adaptive = modal.querySelector('.charlab-adaptive');
    const themeControls = modal.querySelector('.charlab-theme-controls');
    // Theme is a global CharLab preference, independent of the currently edited card.
    // Fall back to the card/draft values once for users upgrading from older versions.
    hue.value = String(themeSettings?.hue ?? source?.hue ?? 150);
    adaptive.checked = themeSettings?.adaptive ?? Boolean(source?.adaptive);

    function updateTheme() {
        const quoteColor = getComputedStyle(document.body).getPropertyValue('--SmartThemeQuoteColor').trim();
        modal.style.setProperty('--charlab-accent', adaptive.checked && quoteColor ? quoteColor : `hsl(${hue.value} 48% 38%)`);
        hue.disabled = adaptive.checked;
        writeThemeSettings(hue.value, adaptive.checked);
        persistDraft();
    }
    hue.addEventListener('input', updateTheme);
    adaptive.addEventListener('change', updateTheme);
    modal.querySelector('.charlab-theme-toggle').addEventListener('click', () => { themeControls.hidden = !themeControls.hidden; });

    render();
    if (draft?.sections) status.textContent = 'Recovered your autosaved draft.';

    sectionList.addEventListener('click', event => {
        const remove = event.target.closest('.charlab-remove');
        if (remove) {
            sectionsState.splice(Number(remove.dataset.index), 1);
            if (!sectionsState.length) selectedSection = -1;
            else if (selectedSection >= sectionsState.length) selectedSection = sectionsState.length - 1;
            persistDraft(); render(); return;
        }
        const button = event.target.closest('.charlab-section');
        if (button && selectedSection !== Number(button.dataset.index)) { selectedSection = Number(button.dataset.index); persistDraft(); render(); }
    });
    fieldList.addEventListener('click', event => {
        if (event.target.closest('.charlab-add-field')) {
            const section = sectionsState[selectedSection];
            if (!section) return;
            section.fields.push({ name: 'New characteristic', value: '' });
            section.active = section.fields.length - 1;
            persistDraft(); render();
            const button = fieldList.querySelector(`.charlab-field[data-index="${section.active}"]`);
            if (button) renameItem(button, () => section.fields[section.active], name => { section.fields[section.active].name = name; });
            return;
        }
        const remove = event.target.closest('.charlab-remove');
        if (remove) {
            const section = sectionsState[selectedSection];
            section.fields.splice(Number(remove.dataset.index), 1);
            section.active = Math.max(0, Math.min(section.active, section.fields.length - 1));
            persistDraft(); render(); return;
        }
        const button = event.target.closest('.charlab-field');
        if (button && sectionsState[selectedSection].active !== Number(button.dataset.index)) { sectionsState[selectedSection].active = Number(button.dataset.index); persistDraft(); render(); }
    });

    modal.querySelector('.charlab-add-section').addEventListener('click', () => {
        sectionsState.push({ name: 'New section', value: '', active: 0, fields: [] });
        selectedSection = sectionsState.length - 1;
        persistDraft(); render();
        const button = sectionList.querySelector(`.charlab-section[data-index="${selectedSection}"]`);
        if (button) renameItem(button, () => sectionsState[selectedSection], name => { sectionsState[selectedSection].name = name; });
    });
    sectionList.addEventListener('dblclick', event => {
        const button = event.target.closest('.charlab-section');
        if (!button) return;
        const index = Number(button.dataset.index);
        renameItem(button, () => sectionsState[index], name => { sectionsState[index].name = name; });
    });
    fieldList.addEventListener('dblclick', event => {
        const button = event.target.closest('.charlab-field');
        if (!button) return;
        const index = Number(button.dataset.index);
        renameItem(button, () => sectionsState[selectedSection]?.fields[index], name => { sectionsState[selectedSection].fields[index].name = name; });
    });
    modal.querySelector('.charlab-close').addEventListener('click', closeModal);
    modal.addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); });

    modal.querySelectorAll('.charlab-shortcuts [data-action]').forEach(button => {
        button.addEventListener('click', () => {
            const action = button.dataset.action;
            persistDraft();
            closeModal();

            // Use SillyTavern's own controls so their native popup workflows run.
            if (action === 'extended-description') {
                const advancedButton = document.querySelector('#advanced_div');
                if (advancedButton) advancedButton.click();
                else console.warn('[CharLab] SillyTavern advanced description control was not found.');
                return;
            }

            if (action === 'character-lorebook') {
                const worldButton = document.querySelector('#world_button');
                if (worldButton) {
                    // Shift-click is SillyTavern's native shortcut for the character lorebook picker.
                    worldButton.dispatchEvent(new MouseEvent('click', {
                        bubbles: true,
                        cancelable: true,
                        shiftKey: true,
                    }));
                } else {
                    console.warn('[CharLab] SillyTavern character lorebook control was not found.');
                }
            }
        });
    });

    updateTheme();
    modal.querySelector('.charlab-save').addEventListener('click', async () => {
        const nativeDescription = document.querySelector('#description_textarea');
        if (!nativeDescription) { status.textContent = 'The native character description field was not found.'; return; }
        const generated = buildDescription(sectionsState);
        const previousGenerated = String(saved?.generated ?? '');
        const currentText = nativeDescription.value.trimEnd();
        const baseText = previousGenerated && currentText.endsWith(previousGenerated)
            ? currentText.slice(0, -previousGenerated.length).trimEnd()
            : currentText;
        const nextDescription = baseText ? `${baseText}\n\n${generated}` : generated;
        const extensionData = {
            sections: clone(sectionsState),
            selected: Math.max(0, selectedSection),
            generated,
            hue: Number(hue.value),
            adaptive: adaptive.checked,
        };
        nativeDescription.value = nextDescription;
        nativeDescription.dispatchEvent(new Event('input', { bubbles: true }));
        nativeDescription.dispatchEvent(new Event('change', { bubbles: true }));
        setExtensionDataOnForm(extensionData);
        const context = getContext();
        const id = Number(context.characterId);
        if (Number.isInteger(id) && id >= 0 && typeof context.writeExtensionField === 'function') {
            try { await context.writeExtensionField(id, FIELD, extensionData); }
            catch (error) {
                console.error('[CharLab] Failed to save extension data:', error);
                status.textContent = 'Description updated, but editor data could not be saved to the card.';
                return;
            }
        }
        removeDraft(character);
        document.querySelector('#character_popup_ok')?.click();
        closeModal();
    });
}

export function activate() {
    addLauncher();
    if (!delegatedClickInstalled) {
        document.addEventListener('click', event => {
            const launcher = event.target instanceof Element ? event.target.closest('.charlab-launch') : null;
            if (!launcher) return;
            event.preventDefault(); event.stopPropagation(); openModal();
        }, true);
        delegatedClickInstalled = true;
    }
    if (!launcherObserver) {
        launcherObserver = new MutationObserver(() => addLauncher());
        launcherObserver.observe(document.body, { childList: true, subtree: true });
    }
}
