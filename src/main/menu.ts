// The app menu: standard Edit/Window roles (copy/paste need them on macOS)
// plus Superconductor's commands, which the window carries out.
import { app, type BrowserWindow, Menu, type MenuItemConstructorOptions } from "electron";
import type { MenuCommand } from "../shared/types.ts";

export function installMenu(win: () => BrowserWindow | null): void {
  const send = (command: MenuCommand) => () => win()?.webContents.send("menu:command", command);
  const item = (label: string, accelerator: string, command: MenuCommand): MenuItemConstructorOptions => ({
    label,
    accelerator,
    click: send(command),
  });
  const mac = process.platform === "darwin";

  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              item("Settings…", "Cmd+,", "settings"),
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          } as MenuItemConstructorOptions,
        ]
      : []),
    {
      label: "File",
      submenu: [
        item("Make Music", "CmdOrCtrl+N", "newFeature"),
        item("Add a Wish…", "CmdOrCtrl+Shift+E", "addWish"),
        item("New Chat Tab", "CmdOrCtrl+T", "newChat"),
        item("New Terminal", "CmdOrCtrl+Shift+T", "newTerminal"),
        { type: "separator" },
        item("Configure…", "CmdOrCtrl+Shift+O", "addRepo"),
        ...(mac ? [] : ([{ type: "separator" }, item("Settings…", "Ctrl+,", "settings"), { role: "quit" }] as MenuItemConstructorOptions[])),
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        item("Chat", "CmdOrCtrl+1", "showChat"),
        item("Changes", "CmdOrCtrl+2", "showChanges"),
        item("Toggle Terminal", "CmdOrCtrl+J", "toggleTerminal"),
        item("Focus Message Box", "CmdOrCtrl+L", "focusComposer"),
        item("Find in Chat…", "CmdOrCtrl+F", "findInChat"),
        { type: "separator" },
        // The window reads these keys itself, and not while typing: the menu shows them without taking them.
        { ...item("Back", mac ? "Cmd+[" : "Alt+Left", "back"), registerAccelerator: false },
        { ...item("Forward", mac ? "Cmd+]" : "Alt+Right", "forward"), registerAccelerator: false },
        { type: "separator" },
        // The inbox's "next unread" (the 🔔): the most urgent chat that asked, stopped or finished while you were away.
        item("Next Unread", "CmdOrCtrl+Shift+U", "nextUnread"),
        { type: "separator" },
        item("Next Chat Tab", "CmdOrCtrl+Shift+]", "nextChat"),
        item("Previous Chat Tab", "CmdOrCtrl+Shift+[", "prevChat"),
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "reload", accelerator: "CmdOrCtrl+Shift+R" },
        { role: "toggleDevTools" },
      ],
    },
    {
      label: "Music",
      submenu: [
        item("Run All / Restart", "CmdOrCtrl+R", "run"),
        item("Stop Claude", "CmdOrCtrl+.", "stopClaude"),
        { type: "separator" },
        item("Next Feature", "CmdOrCtrl+Alt+Down", "nextFeature"),
        item("Previous Feature", "CmdOrCtrl+Alt+Up", "prevFeature"),
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
