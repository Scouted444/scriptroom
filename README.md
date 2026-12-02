# Scriptroom

Invite-only screenplay writer that works on phones, tablets and computers (installable as an app).

- Auto-formatting: scene headings, action, characters, parentheticals, dialogue, transitions
- Enter / Tab element flow, character & location autocomplete
- Scenes outline, character stats & rename, notes, saved versions
- Find & replace, focus mode, undo/redo, offline-safe autosave
- Import Fountain / Final Draft (.fdx); export PDF, Fountain, FDX

Backend: Supabase (auth + Postgres with row-level security). New accounts need a valid signup code, enforced in the database.
