const FIELD = 'charlab';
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
    document.querySelector('.charlab-modal')?.remove();
    lastFocus?.focus?.();
}

function openModal() {
    const character = getCurrentCharacter();
    const saved = character?.data?.extensions?.[FIELD] ?? null;
    const draft = readDraft(character);
    const source = draft?.sections ? draft : saved;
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
            <button type="button" data-target="#description_textarea">Extended description</button>
            <button type="button" data-target=".character_world_info_selector">Character lorebook</button>
            <button type="button" data-target="#world_info">Chat lorebook</button>
            <button type="button" data-target="#firstmessage_textarea">First message</button>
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
            <div class="charlab-section-add-slot"></div>
            <div class="charlab-sections" aria-label="Character sections"></div>
          </aside>
          <section class="charlab-fields">
            <div class="charlab-field-list" aria-label="Section fields"></div>
            <button class="charlab-add-field" type="button">＋ Add characteristic</button>
            <div class="charlab-field-add-slot"></div>
          </section>
        </main>
        <footer class="charlab-footer">
          <span class="charlab-status" aria-live="polite">Draft autosaves while you work.</span>
          <button class="charlab-save" type="button">Save to character description</button>
        </footer>
      </div>`;
    document.body.append(modal);

    const avatarImage = modal.querySelector('.charlab-avatar img');
    avatarImage.src = character?.avatar ? `/characters/${encodeURIComponent(character.avatar)}` : 'img/ai4.png';
    const sectionList = modal.querySelector('.charlab-sections');
    const fieldList = modal.querySelector('.charlab-field-list');
    const status = modal.querySelector('.charlab-status');
    const sectionAddSlot = modal.querySelector('.charlab-section-add-slot');
    const fieldAddSlot = modal.querySelector('.charlab-field-add-slot');
    let pendingAddKind = null;

    function persistDraft() {
        writeDraft(character, {
            sections: clone(sectionsState),
            selected: Math.max(0, selectedSection),
            hue: Number(hue.value),
            adaptive: adaptive.checked,
            updatedAt: Date.now(),
        });
        status.textContent = 'Draft autosaved. Press Save to update the character description.';
    }

    function closeAddForms() {
        sectionAddSlot.innerHTML = '';
        fieldAddSlot.innerHTML = '';
        pendingAddKind = null;
    }

    function showAddForm(kind) {
        closeAddForms();
        pendingAddKind = kind;
        const slot = kind === 'section' ? sectionAddSlot : fieldAddSlot;
        slot.innerHTML = `<form class="charlab-inline-add"><input class="charlab-inline-input" type="text" maxlength="100" placeholder="${kind === 'section' ? 'Section name' : 'Characteristic name'}" aria-label="${kind === 'section' ? 'Section name' : 'Characteristic name'}"><button type="submit">Add</button><button type="button" class="charlab-inline-cancel">Cancel</button></form>`;
        const form = slot.querySelector('form');
        const input = form.querySelector('input');
        input.focus();
        form.addEventListener('submit', event => {
            event.preventDefault();
            const name = input.value.trim();
            if (!name) { input.focus(); return; }
            if (kind === 'section') {
                sectionsState.push({ name, value: '', active: 0, fields: [] });
                selectedSection = sectionsState.length - 1;
            } else {
                const section = sectionsState[selectedSection];
                if (!section) return;
                section.fields.push({ name, value: '' });
                section.active = section.fields.length - 1;
            }
            closeAddForms();
            persistDraft();
            render();
        });
        form.querySelector('.charlab-inline-cancel').addEventListener('click', closeAddForms);
    }

    function render() {
        sectionList.innerHTML = sectionsState.map((section, index) => `
          <div class="charlab-section-row">
            <button type="button" class="charlab-section ${index === selectedSection ? 'selected' : ''}" data-index="${index}">${escapeHtml(section.name)}</button>
            <button type="button" class="charlab-remove" data-kind="section" data-index="${index}" aria-label="Delete ${escapeHtml(section.name)}" title="Delete section">×</button>
          </div>`).join('');

        const section = sectionsState[selectedSection];
        if (!section) {
            fieldList.innerHTML = '<p class="charlab-empty">Add a section to begin.</p>';
            modal.querySelector('.charlab-add-field').disabled = true;
            return;
        }
        modal.querySelector('.charlab-add-field').disabled = false;
        const fieldRows = section.fields.map((field, index) => `
          <div class="charlab-field-row">
            <button type="button" class="charlab-field ${index === section.active ? 'selected' : ''}" data-index="${index}">${escapeHtml(field.name)}</button>
            <button type="button" class="charlab-remove" data-kind="field" data-index="${index}" aria-label="Delete ${escapeHtml(field.name)}" title="Delete characteristic">×</button>
          </div>`).join('');

        if (section.fields.length) {
            if (!section.fields[section.active]) section.active = 0;
            const field = section.fields[section.active];
            fieldList.innerHTML = `${fieldRows}
              <label class="charlab-editor-label" for="charlab-editor">${escapeHtml(field.name)}</label>
              <textarea id="charlab-editor" class="charlab-editor" placeholder="Enter ${escapeHtml(field.name.toLowerCase())}..."></textarea>`;
            const editor = fieldList.querySelector('#charlab-editor');
            editor.value = field.value;
            editor.addEventListener('input', () => { field.value = editor.value; persistDraft(); });
        } else {
            fieldList.innerHTML = `${fieldRows}
              <label class="charlab-editor-label" for="charlab-section-editor">${escapeHtml(section.name)} notes</label>
              <textarea id="charlab-section-editor" class="charlab-editor" placeholder="Enter information for this section..."></textarea>`;
            const editor = fieldList.querySelector('#charlab-section-editor');
            editor.value = section.value;
            editor.addEventListener('input', () => { section.value = editor.value; persistDraft(); });
        }
    }

    const hue = modal.querySelector('.charlab-hue');
    const adaptive = modal.querySelector('.charlab-adaptive');
    const themeControls = modal.querySelector('.charlab-theme-controls');
    hue.value = String(source?.hue ?? 150);
    adaptive.checked = Boolean(source?.adaptive);

    function updateTheme() {
        const quoteColor = getComputedStyle(document.body).getPropertyValue('--SmartThemeQuoteColor').trim();
        modal.style.setProperty('--charlab-accent', adaptive.checked && quoteColor ? quoteColor : `hsl(${hue.value} 48% 38%)`);
        hue.disabled = adaptive.checked;
        persistDraft();
    }
    hue.addEventListener('input', updateTheme);
    adaptive.addEventListener('change', updateTheme);
    modal.querySelector('.charlab-theme-toggle').addEventListener('click', () => { themeControls.hidden = !themeControls.hidden; });

    render();
    if (draft?.sections) status.textContent = 'Recovered your autosaved draft.';

    modal.querySelector('.charlab-avatar').addEventListener('click', () => document.querySelector('#add_avatar_button')?.click());
    sectionList.addEventListener('click', event => {
        const remove = event.target.closest('.charlab-remove');
        if (remove) {
            sectionsState.splice(Number(remove.dataset.index), 1);
            if (!sectionsState.length) selectedSection = -1;
            else if (selectedSection >= sectionsState.length) selectedSection = sectionsState.length - 1;
            closeAddForms(); persistDraft(); render(); return;
        }
        const button = event.target.closest('.charlab-section');
        if (button) { selectedSection = Number(button.dataset.index); closeAddForms(); persistDraft(); render(); }
    });
    fieldList.addEventListener('click', event => {
        const remove = event.target.closest('.charlab-remove');
        if (remove) {
            const section = sectionsState[selectedSection];
            section.fields.splice(Number(remove.dataset.index), 1);
            section.active = Math.max(0, Math.min(section.active, section.fields.length - 1));
            persistDraft(); render(); return;
        }
        const button = event.target.closest('.charlab-field');
        if (button) { sectionsState[selectedSection].active = Number(button.dataset.index); persistDraft(); render(); }
    });

    modal.querySelector('.charlab-add-section').addEventListener('click', () => showAddForm('section'));
    modal.querySelector('.charlab-add-field').addEventListener('click', () => {
        if (sectionsState[selectedSection]) showAddForm('field');
    });
    modal.querySelector('.charlab-close').addEventListener('click', closeModal);
    modal.addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); });

    modal.querySelectorAll('.charlab-shortcuts [data-target]').forEach(button => {
        button.addEventListener('click', () => {
            const target = document.querySelector(button.dataset.target);
            if (!target) { status.textContent = 'That standard panel is not available in the current editor.'; return; }
            persistDraft();
            closeModal();
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            target.focus?.();
            if (target.matches('select')) target.click();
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
