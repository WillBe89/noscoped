import { contextBridge, ipcRenderer } from "electron";

type Listener = (payload: any) => void;

contextBridge.exposeInMainWorld("noscoped", {
  // Username search
  searchUsername: (runId: string, username: string, tools: string[]) =>
    ipcRenderer.invoke("search:username", { runId, username, tools }),

  // Email exposure
  hibp: (email: string) => ipcRenderer.invoke("email:hibp", { email }),
  holehe: (runId: string, email: string) => ipcRenderer.invoke("email:holehe", { runId, email }),
  ignorant: (runId: string, cc: string, number: string) =>
    ipcRenderer.invoke("phone:ignorant", { runId, cc, number }),
  theharvester: (runId: string, domain: string) =>
    ipcRenderer.invoke("domain:theharvester", { runId, domain }),
  spiderfootEmail: (runId: string, email: string) =>
    ipcRenderer.invoke("email:spiderfoot", { runId, email }),

  // SpiderFoot server
  spiderfootStart: () => ipcRenderer.invoke("spiderfoot:start"),
  spiderfootStop: () => ipcRenderer.invoke("spiderfoot:stop"),
  spiderfootOpen: () => ipcRenderer.invoke("spiderfoot:open"),

  // Config
  getConfig: () => ipcRenderer.invoke("config:get"),
  setConfig: (patch: any) => ipcRenderer.invoke("config:set", patch),
  vaultStatus: () => ipcRenderer.invoke("vault:status"),
  settingsExport: (passphrase: string) => ipcRenderer.invoke("settings:export", { passphrase }),
  settingsImport: (passphrase: string) => ipcRenderer.invoke("settings:import", { passphrase }),

  // First-run installer
  installStatus: () => ipcRenderer.invoke("install:status"),
  installRun: () => ipcRenderer.invoke("install:run"),

  // Premium supporter unlock (Lemon Squeezy)
  licenseStatus: () => ipcRenderer.invoke("license:status"),
  licenseActivate: (key: string) => ipcRenderer.invoke("license:activate", { key }),
  licenseTest: (key: string) => ipcRenderer.invoke("license:test", { key }),

  // AI assistant (premium)
  aiStatus: () => ipcRenderer.invoke("ai:status"),
  aiAsk: (message: string, context: string) => ipcRenderer.invoke("ai:ask", { message, context }),
  aiCancel: () => ipcRenderer.invoke("ai:cancel"),

  // AI-drafted removal emails (premium)
  localeCountry: () => ipcRenderer.invoke("locale:country"),
  mailDraft: (target: string, name: string, location: string, law: string, listingUrl: string, brokerCountry: string) =>
    ipcRenderer.invoke("mail:draft", { target, name, location, law, listingUrl, brokerCountry }),
  mailSend: (to: string, subject: string, body: string) =>
    ipcRenderer.invoke("mail:send", { to, subject, body }),

  // Identities + exposure reports (premium)
  identitiesList: () => ipcRenderer.invoke("identities:list"),
  identitiesAdd: (i: any) => ipcRenderer.invoke("identities:add", i),
  identitiesRemove: (id: string) => ipcRenderer.invoke("identities:remove", { id }),
  reportGenerate: (id: string) => ipcRenderer.invoke("report:generate", { id }),
  reportSchedule: (enabled: boolean, intervalHours: string) => ipcRenderer.invoke("report:schedule", { enabled, intervalHours }),
  reportStatus: () => ipcRenderer.invoke("report:status"),

  // Monitoring + exposure score (premium)
  monitorsList: () => ipcRenderer.invoke("monitors:list"),
  monitorsAdd: (m: any) => ipcRenderer.invoke("monitors:add", m),
  monitorsRemove: (id: string) => ipcRenderer.invoke("monitors:remove", { id }),
  monitorsRun: (id: string) => ipcRenderer.invoke("monitors:run", { id }),
  autostartSet: (enabled: boolean) => ipcRenderer.invoke("monitors:autostart", { enabled }),
  autostartStatus: () => ipcRenderer.invoke("monitors:autostartStatus"),

  // Misc
  openExternal: (url: string) => ipcRenderer.invoke("open:external", url),
  copyText: (text: string) => ipcRenderer.invoke("clip:write", text),
  cancel: (runId: string) => ipcRenderer.invoke("run:cancel", runId),

  // Streaming events
  on: (channel: string, cb: Listener) => {
    const allowed = [
      "search:hit",
      "search:log",
      "search:tooldone",
      "search:done",
      "email:log",
      "install:log",
      "install:progress",
      "install:done",
      "monitors:updated",
      "monitors:alert",
      "report:sent",
      "ai:chunk",
      "ai:action",
      "ai:done",
    ];
    if (!allowed.includes(channel)) return;
    ipcRenderer.on(channel, (_e, payload) => cb(payload));
  },
});
