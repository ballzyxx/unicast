# Unicast

Costume and appareance changer for TERA with in-game UI.   
There is support for Online Mode, allowing other users of the module to see your changes.

**Full support for patches 92 and 100, including Agaia Online, Arborea Reborn and Asura TERA.**

## Commands

Toolbox(/8) | Command description
--- | ---
**u ui** | Opens UI (alternatively use **Ctrl+Shift+U**).
**u reset `slot`** | Resets a slot (resets all if no slot is specified - ex: `u reset body`, `u reset`).
**u equip `itemId`** | Equips an item by id.
**u toggle** | Toggles mod on or off.
**u connect** | Connects to the costume server.
**u disconnect** | Disconnects from the costume server.
**u refresh** | Refreshes other mod user's appearance.

## This copy

- **Every server, automatically.** When you connect to a server, Unicast reads that game client's own item list and adds every costume, weapon skin, footstep and gear look that its built-in list is missing. This happens for each server you play in one Toolbox session, not only the first one.
- **Every mount and pet.** The same read adds every mount look (ground and flying) and every pet and partner the game client has, plus any other creature model the Pets list was missing. Newer flying mounts are also recognised when you ride them, so your flying pick shows on them too. The Followers tab is now called Mounts (it holds Mounts and Pets). In Pets, real pets and partners come first with their pictures, entries named "1", "???" or "!!!" get a real name, and different models with the same name are numbered. Creature models (monsters, NPCs and objects) are hidden until you tick "Show creature models".
- **Remembered per server.** The found skins, mounts and pets are saved in `servers/` (one file per server), so the next time you log in there they show at once.
- **Right race only.** Found costumes keep their race and class limits, so you only see the ones your character can wear.
- **New look.** The window uses the new "Prism" theme. The old colours are still in Settings → Themes as "Classic".
- **Resizable window.** Drag the bottom-right corner of the window, or use Settings → Window Width / Window Height. The size is remembered.
- **Fixes.** Closing Unicast only removes its own Ctrl+Shift+U hotkey (it used to remove every mod's hotkeys). `u equip` no longer crashes on unknown ids, and its race check no longer mixes up male and female. Online Mode sends a random id made once on your PC (`online-id.json`) instead of one built from your network cards' MAC addresses. The Weapons lists (Costumes and Gear) show only your class's weapons, sorted A-Z, and the Dark, Earth and Fire Spirit effects have icons. Your chosen pet now stays when you summon your pet again (it used to go back to your real pet), and other Online Mode users' chosen pets show for you. Their changes no longer make your own pet disappear and come back. A chosen pet also shows on a pet that has an in-game appearance change. Other Online Mode users keep their look on your screen when the game resends their gear (for example after they die in a duel) and when they come back into view; before, the game's own look arrived after Unicast's and replaced it. Your own look also comes back when you close the dressing room (it used to stay off until you changed channel or zone). A preset or saved look with a mount this server does not have (for example one saved on another server) no longer breaks the Character tab: it used to stop drawing, and the next click gave a red "cats[activeSubTab][itemCategory]" error. Using a preset skips the skins, mounts and pets this server does not have, and says how many it skipped.

## Support

If you need help, join our Discord: https://discord.gg/CZMYNhXwwS

## Author

ballzyxx

Based on https://github.com/soler91/unicast-free
