# CharLab

SillyTavern character editor extension. Copy this folder to
`SillyTavern/public/scripts/extensions/third-party/CharLab`, then reload the page.
Open a character in the standard character editor and use the butterfly button beside
Character Description.

CharLab provides editable sections and characteristics, autosaves an in-progress draft
locally per character, and writes the generated profile into the native character
Description field when **Save to character description** is pressed. The extension
also stores its editable structure in the character card's extension data.

The extension does not read chat messages or roleplay history. Draft autosave is local
to the browser and keyed to the selected character; final saving uses SillyTavern's
normal character editor save flow.


In the editor, characteristic buttons are arranged in a horizontally scrollable row. Click a characteristic to edit its value; double-click a section or characteristic name to rename it. New items are created immediately and their values are autosaved locally while you type.
