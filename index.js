const FIELD = 'charlab';
const defaults = [
    { name: 'The main', fields: ['Name', 'Birthday', 'Age', 'Gender'].map(name => ({ name, value: '' })) },
    { name: 'Appearance', fields: ['Height', 'Hair', 'Skin', 'Face', 'Body', 'Eye color', 'Features', 'Accessories', 'Clothing'].map(name => ({ name, value: '' })) },
    { name: 'Movement', fields: [] },
    { name: 'Voice', fields: [] },
    { name: 'Speech', fields: [] },
    { name: 'Behavior', fields: ['Personality', 'Alone', 'In public', 'Likes', 'Dislikes', 'Petty Habits', 'Phobias', 'Reaction to touch', 'Everyday personality traits'].map(name => ({ name, value: '' })) },
    { name: 'Sexual Behavior', fields: ['Genitals', 'Role', 'Sexual Style', 'Preferences (Kinks)', 'Aftercare'].map(name => ({ name, value: '' })) },
    { name: 'Biography', fields: [] },
];

const clone = value => JSON.parse(JSON.stringify(value));
const context = () => SillyTavern.getContext();
const tr = text => context().t?.(text) ?? text;
let activeButton;
let launcherObserver;
let clickListenerAdded = false;

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function currentCharacter() {
    const ctx = context();
    const id = Number(ctx.characterId);
    return Number.isInteger(id) && id >= 0 ? ctx.characters?.[id] ?? null : null;
}

function addLauncher() {
    const head = document.querySelector('#description_div .flex-container.alignitemscenter');
    if (!head || head.querySelector('.charlab-launch')) return;
    const button = document.createElement('button');
    button.className = 'charlab-launch menu_button';
    button.type = 'button';
    button.title = 'Open CharLab';
    button.setAttribute('aria-label', 'Open CharLab');
    button.textContent = '🦋';
    head.append(button);
}

function open() {
    let character = null;
    try { character = currentCharacter(); } catch { /* Opening the editor does not require chat context. */ }
    close();
    activeButton = document.activeElement;
    const saved = character?.data?.extensions?.[FIELD];
    const rawSections = saved?.sections?.length ? clone(saved.sections) : clone(defaults);
    const state = rawSections.map(section => ({
        name: String(section?.name ?? 'Section'),
        value: String(section?.value ?? ''),
        active: Number.isInteger(section?.active) ? section.active : 0,
        fields: Array.isArray(section?.fields) ? section.fields.map(field => typeof field === 'string'
            ? { name: field, value: '' }
            : { name: String(field?.name ?? 'Field'), value: String(field?.value ?? '') }) : [],
    }));
    const modal = document.createElement('section');
    modal.className = 'charlab-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <header class="charlab-top"><button class="charlab-avatar" type="button" title="${escapeHtml(tr('Click to select a new avatar for this character'))}"><img src="${escapeHtml(character?.avatar ? `/characters/${encodeURIComponent(character.avatar)}` : '')}" alt="avatar"></button>
        <div class="charlab-shortcuts"><button data-target="#description_textarea">${escapeHtml(tr('Character Description'))}</button><button data-target="#character_world">${escapeHtml(tr('Character Lorebook'))}</button><button data-target="#world_info">${escapeHtml(tr('Chat Lorebook'))}</button><button data-target="#firstmessage_textarea">${escapeHtml(tr('First message'))}</button></div>
        <div class="charlab-theme"><input class="charlab-hue" type="range" min="95" max="170" value="145" aria-label="Theme hue"><label><input class="charlab-adaptive" type="checkbox"> ${escapeHtml(tr('Adaptive theme'))}</label></div><button class="charlab-close" type="button" title="${escapeHtml(tr('Close'))}">×</button></header>
      <main class="charlab-body"><aside class="charlab-nav"><button class="charlab-add-section">+ ${escapeHtml(tr('Add'))}</button><div class="charlab-sections"></div></aside><section class="charlab-fields"><div class="charlab-field-list"></div><button class="charlab-add-field">+</button></section></main>
      <footer class="charlab-footer"><button class="charlab-save">${escapeHtml(tr('Save'))}</button></footer>`;
    document.body.append(modal);
    const sections = modal.querySelector('.charlab-sections');
    const fieldList = modal.querySelector('.charlab-field-list');
    let selected = Math.min(saved?.selected ?? 0, Math.max(0, state.length - 1));

    function render() {
        sections.innerHTML = state.map((section, i) => `<div class="charlab-section-row"><button class="charlab-section ${i === selected ? 'selected' : ''}" data-index="${i}">${escapeHtml(section.name)}</button><button class="charlab-remove" data-kind="section" data-index="${i}" title="${escapeHtml(tr('Delete'))}">×</button></div>`).join('');
        const section = state[selected];
        fieldList.innerHTML = section ? section.fields.map((field, i) => `<div class="charlab-field-row"><button class="charlab-field ${section.active === i ? 'selected' : ''}" data-index="${i}">${escapeHtml(field.name)}</button><button class="charlab-remove" data-kind="field" data-index="${i}" title="${escapeHtml(tr('Delete'))}">×</button></div>`).join('') : '';
        if (section?.fields.length) {
            if (!Number.isInteger(section.active) || !section.fields[section.active]) section.active = 0;
            const entry = section.fields[section.active];
            fieldList.insertAdjacentHTML('beforeend', `<label class="charlab-editor-label">${escapeHtml(entry.name)}:</label><textarea class="charlab-editor" aria-label="${escapeHtml(entry.name)}"></textarea>`);
            fieldList.querySelector('.charlab-editor').value = entry.value || '';
            fieldList.querySelector('.charlab-editor').addEventListener('input', e => entry.value = e.target.value);
        } else if (section) {
            fieldList.insertAdjacentHTML('beforeend', `<textarea class="charlab-editor charlab-section-editor" aria-label="${escapeHtml(section.name)}"></textarea>`);
            fieldList.querySelector('textarea').value = section.value || '';
            fieldList.querySelector('textarea').addEventListener('input', e => section.value = e.target.value);
        }
    }
    render();
    modal.querySelector('.charlab-avatar').onclick = () => document.querySelector('#add_avatar_button')?.click();
    sections.addEventListener('click', e => {
        const remove = e.target.closest('.charlab-remove');
        if (remove) {
            state.splice(Number(remove.dataset.index), 1);
            selected = Math.min(selected, state.length - 1);
            render();
            return;
        }
        const item = e.target.closest('.charlab-section');
        if (item) { selected = Number(item.dataset.index); render(); }
    });
    fieldList.addEventListener('click', e => {
        const remove = e.target.closest('.charlab-remove');
        if (remove) {
            state[selected].fields.splice(Number(remove.dataset.index), 1);
            state[selected].active = Math.min(state[selected].active || 0, state[selected].fields.length - 1);
            render(); return;
        }
        const item = e.target.closest('.charlab-field');
        if (item) { state[selected].active = Number(item.dataset.index); render(); }
    });
    modal.querySelector('.charlab-add-section').onclick = () => {
        const name = prompt(tr('Section name'));
        if (name?.trim()) { state.push({ name: name.trim(), fields: [] }); selected = state.length - 1; render(); }
    };
    modal.querySelector('.charlab-add-field').onclick = () => {
        if (!state[selected]) return;
        const name = prompt(tr('Field name'));
        if (name?.trim()) { state[selected].fields.push({ name: name.trim(), value: '' }); state[selected].active = state[selected].fields.length - 1; render(); }
    };
    modal.querySelector('.charlab-close').onclick = close;
    modal.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    modal.querySelectorAll('.charlab-shortcuts button').forEach(button => button.onclick = () => {
        const target = document.querySelector(button.dataset.target);
        close();
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target?.focus?.();
    });
    const hue = modal.querySelector('.charlab-hue');
    const adaptive = modal.querySelector('.charlab-adaptive');
    hue.value = saved?.hue ?? 145;
    adaptive.checked = Boolean(saved?.adaptive);
    const setHue = () => modal.style.setProperty('--charlab-hue', adaptive.checked ? getComputedStyle(document.body).getPropertyValue('--SmartThemeQuoteColor') || '#4e9c79' : `hsl(${hue.value} 48% 36%)`);
    hue.oninput = setHue; adaptive.onchange = setHue; setHue();
    modal.querySelector('.charlab-save').onclick = async () => {
        const nativeDescription = document.querySelector('#description_textarea');
        if (!nativeDescription) return;
        const output = ['About {{char}}:', '', ...state.flatMap(section => {
            const lines = [section.name];
            for (const field of section.fields) lines.push(`${field.name}: ${field.value || ''}`);
            if (section.value) lines.push(section.value);
            return [...lines, ''];
        })].join('\n').trimEnd();
        const previous = saved?.generated || '';
        const existing = nativeDescription.value.trimEnd();
        const base = previous && existing.endsWith(previous) ? existing.slice(0, -previous.length).trimEnd() : existing;
        nativeDescription.value = base ? `${base}\n\n${output}` : output;
        nativeDescription.dispatchEvent(new Event('input', { bubbles: true }));
        nativeDescription.dispatchEvent(new Event('change', { bubbles: true }));
        const ctx = context();
        const id = Number(ctx.characterId);
        if (character && Number.isInteger(id) && typeof ctx.writeExtensionField === 'function') {
            await ctx.writeExtensionField(id, FIELD, { sections: state, selected, generated: output, hue: Number(hue.value), adaptive: adaptive.checked });
        }
        document.querySelector('#character_popup_ok')?.click();
        close();
    };
}

function close() {
    document.querySelector('.charlab-modal')?.remove();
    activeButton?.focus?.();
}

export function activate() {
    addLauncher();
    if (!clickListenerAdded) {
        document.addEventListener('click', event => {
            if (event.target.closest?.('.charlab-launch')) {
                event.preventDefault();
                event.stopPropagation();
                open();
            }
        }, true);
        clickListenerAdded = true;
    }
    if (!launcherObserver) {
        launcherObserver = new MutationObserver(addLauncher);
        launcherObserver.observe(document.body, { childList: true, subtree: true });
    }
}
