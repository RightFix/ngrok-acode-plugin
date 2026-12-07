import plugin from '../plugin.json';

interface AcodeAlert {
  (title: string, message: string): void;
}
interface AcodePrompt {
  (title: string, message?: string): Promise<string | null>;
}
interface AcodeConfirm {
  (title: string, message: string): Promise<boolean>;
}
interface AcodeSelect {
  (title: string, options: string[]): Promise<string | null>;
}
interface Terminal { id: string; }
interface TerminalModule {
  create(options: { name: string }): Promise<Terminal>;
  write(id: string, content: string): Promise<void>;
}
interface AcodeCommand {
  name: string;
  description: string;
  requiresView?: boolean;
  exec: (view?: unknown, args?: unknown) => void | Promise<void>;
}
interface CommandApi {
  add: (cmd: AcodeCommand) => void;
  remove: (name: string) => void;
}
interface CommandsModule {
  addCommand?: (cmd: AcodeCommand) => void;
  removeCommand?: (name: string) => void;
  registry?: { add: (cmd: AcodeCommand) => void; remove: (name: string) => void };
}
interface AcodeModule {
  require: (module: string) => unknown;
  addIcon?: (name: string, src: string) => void;
  addCommand?: (cmd: AcodeCommand) => void;
  removeCommand?: (name: string) => void;
  toast?: (message: string, duration?: number) => void;
  setPluginInit: (id: string, initFn: (baseUrl: string, $page: unknown, ctx: { cacheFileUrl: string; cacheFile: unknown; firstInit: boolean }) => Promise<void>) => void;
  setPluginUnmount: (id: string, unmountFn: () => void) => void;
}
interface SideButtonOptions {
  text: string;
  icon: string;
  onclick: () => void | Promise<void>;
  backgroundColor?: string;
  textColor?: string;
}
interface SideButton { show: () => void; hide: () => void }

let acode!: AcodeModule;
let editorManager!: { isCodeMirror: boolean; editor?: { commands: { addCommand: (cmd: AcodeCommand) => void; removeCommand: (name: string) => void } } };
let alert!: AcodeAlert;
let prompt!: AcodePrompt;
let confirm!: AcodeConfirm;
let select!: AcodeSelect;
let terminal!: TerminalModule;
let toast: ((message: string, duration?: number) => void) | undefined;

class NgrokPlugin {
  private sideBtn: SideButton | null = null;
  private autoInstalled = false;
  private commandApi: CommandApi | null = null;
  private registeredCommands: AcodeCommand[] = [];
  private baseUrl = '';

  async init(baseUrl: string, firstInit = false): Promise<void> {
    this.baseUrl = String(baseUrl || '').replace(/\/+$/, '') + '/';
    const win = window as Window & { acode?: AcodeModule; editorManager?: { isCodeMirror: boolean; editor?: { commands: { addCommand: (cmd: AcodeCommand) => void; removeCommand: (name: string) => void } } } };
    acode = win.acode as AcodeModule;
    editorManager = win.editorManager as { isCodeMirror: boolean; editor?: { commands: { addCommand: (cmd: AcodeCommand) => void; removeCommand: (name: string) => void } } };
    alert = acode.require('alert') as AcodeAlert;
    prompt = acode.require('prompt') as AcodePrompt;
    confirm = acode.require('confirm') as AcodeConfirm;
    select = acode.require('select') as AcodeSelect;
    terminal = acode.require('terminal') as TerminalModule;
    toast = acode.require('toast') as ((message: string, duration?: number) => void) | undefined;

    this.registerCommands();
    this.setupSideButton();

    if (firstInit) {
      await this.autoInstall();
    }
  }

  /**
   * Resolve add/remove independently so a build that exposes addCommand but not
   * removeCommand still registers commands into the palette registry.
   */
  private getCommands(): CommandApi {
    if (this.commandApi) return this.commandApi;

    let add: ((cmd: AcodeCommand) => void) | null = null;
    let remove: ((name: string) => void) | null = null;

    try {
      const cmds = acode.require('commands') as CommandsModule | null | undefined;
      if (cmds) {
        if (typeof cmds.addCommand === 'function') add = (cmd) => cmds.addCommand!(cmd);
        else if (cmds.registry && typeof cmds.registry.add === 'function') {
          add = (cmd) => cmds.registry!.add(cmd);
        }
        if (typeof cmds.removeCommand === 'function') remove = (name) => cmds.removeCommand!(name);
        else if (cmds.registry && typeof cmds.registry.remove === 'function') {
          remove = (name) => cmds.registry!.remove(name);
        }
      }
    } catch { /* fall through */ }

    try {
      if (!add && typeof acode.addCommand === 'function') add = (cmd) => acode.addCommand!(cmd);
      if (!remove && typeof acode.removeCommand === 'function') {
        remove = (name) => acode.removeCommand!(name);
      }
    } catch { /* fall through */ }

    const editorCommands = editorManager?.editor?.commands;
    if (editorCommands) {
      if (!add && typeof editorCommands.addCommand === 'function') {
        add = (cmd) => editorCommands.addCommand(cmd);
      }
      if (!remove && typeof editorCommands.removeCommand === 'function') {
        remove = (name) => editorCommands.removeCommand(name);
      }
    }

    this.commandApi = {
      add: add ?? (() => console.warn('Ngrok: no command registration API available')),
      remove: remove ?? (() => {}),
    };
    return this.commandApi;
  }

  registerCommands(): void {
    const commands = this.getCommands();

    // requiresView: false keeps these terminal commands available from the
    // palette even when no file/editor is open.
    this.registeredCommands = [
      { name: 'ngrok-install', description: 'Ngrok: Install', requiresView: false, exec: () => this.installNgrok() },
      { name: 'ngrok-run', description: 'Ngrok: Run Tunnel', requiresView: false, exec: () => this.runNgrok() },
      { name: 'ngrok-version', description: 'Ngrok: Check Version', requiresView: false, exec: () => this.checkVersion() },
      { name: 'ngrok-config', description: 'Ngrok: Configure Authtoken', requiresView: false, exec: () => this.configureNgrok() },
      { name: 'ngrok-uninstall', description: 'Ngrok: Uninstall', requiresView: false, exec: () => this.uninstallNgrok() },
      { name: 'ngrok-update', description: 'Ngrok: Update Ngrok', requiresView: false, exec: () => this.updateNgrok() },
      { name: 'ngrok-menu', description: 'Ngrok: Show Menu', requiresView: false, exec: () => this.showNgrokMenu() },
    ];

    try {
      this.registeredCommands.forEach(cmd => commands.add(cmd));
    } catch (e) { console.error('Ngrok: command registration failed', e); }
  }

  private setupSideButton(): void {
    // Icon registration must not prevent the button from being created.
    let icon = 'public';
    try {
      if (typeof acode.addIcon === 'function') {
        acode.addIcon('ngrok-icon', `${this.baseUrl}icon.png`);
        icon = 'ngrok-icon';
      }
    } catch (e) { console.warn('Ngrok: icon registration failed, using fallback', e); }

    try {
      const SideButton = acode.require('sideButton') as ((options: SideButtonOptions) => SideButton) | undefined;
      if (typeof SideButton !== 'function') throw new Error('sideButton module unavailable');
      this.sideBtn = SideButton({
        text: 'Ngrok',
        icon,
        onclick: () => this.showNgrokMenu(),
        backgroundColor: '#4CAF50',
        textColor: '#fff',
      });
      this.sideBtn.show();
    } catch (e) {
      console.error('Ngrok: side button failed, using DOM fallback', e);
      this.setupSideButtonFallback(icon);
    }
  }

  private setupSideButtonFallback(icon: string): void {
    try {
      const container = document.querySelector('.side-buttons') || document.querySelector('#root') || document.body;
      const button = document.createElement('button');
      button.className = 'side-button';
      button.style.backgroundColor = '#4CAF50';
      button.style.color = '#fff';
      button.innerHTML = `<span class="icon ${icon}"></span><span>Ngrok</span>`;
      button.onclick = () => this.showNgrokMenu();
      container.appendChild(button);
      this.sideBtn = {
        show: () => container.appendChild(button),
        hide: () => button.remove(),
      };
    } catch (e) { console.error('Ngrok: side button fallback failed', e); }
  }

  async showNgrokMenu() {
    const options = ['Install ngrok', 'Run ngrok', 'Check version', 'Configure authtoken', 'Update ngrok', 'Uninstall ngrok'];
    try {
      const action = await select('Ngrok Menu', options);
      if (!action) return;
      switch (action) {
        case 'Install ngrok': await this.installNgrok(); break;
        case 'Run ngrok': await this.runNgrok(); break;
        case 'Check version': await this.checkVersion(); break;
        case 'Configure authtoken': await this.configureNgrok(); break;
        case 'Update ngrok': await this.updateNgrok(); break;
        case 'Uninstall ngrok': await this.uninstallNgrok(); break;
      }
    } catch (e) { console.error('Menu error:', e); }
  }

  /** Auto-install on first plugin download (ask user first). */
  private async autoInstall(): Promise<void> {
    if (this.autoInstalled) return;
    try {
      const confirmed = await confirm('Welcome!', 'Ngrok is not installed. Install it now?');
      if (!confirmed) {
        toast?.('Ngrok install skipped. Use Ngrok: Install anytime.');
        return;
      }
      const term = await terminal.create({ name: 'Install Ngrok' });
      await terminal.write(term.id, "apk update && apk add wget && wget https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-linux-arm64.tgz -O ngrok.tgz && tar xvzf ngrok.tgz && mv ngrok /usr/local/bin/ngrok && rm ngrok.tgz\r\n");
      await terminal.write(term.id, "ngrok version\r\n");
      await terminal.write(term.id, 'exit \r\n');
      this.autoInstalled = true;
      toast?.('Ngrok installed!');
    } catch (e) {
      toast?.('Auto-install failed. Use Ngrok: Install manually.');
    }
  }

  async installNgrok(): Promise<void> {
    try {
      const term = await terminal.create({ name: 'Install Ngrok' });
      await terminal.write(term.id, "apk update && apk add wget && wget https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-linux-arm64.tgz -O ngrok.tgz && tar xvzf ngrok.tgz && mv ngrok /usr/local/bin/ngrok && rm ngrok.tgz\r\n");
      await terminal.write(term.id, "ngrok version\r\n");
      await terminal.write(term.id, 'exit \r\n');
      toast?.('Installing ngrok...');
    } catch (error) { toast?.('Error: ' + String(error)); }
  }

  async runNgrok(): Promise<void> {
    let port: string | null;
    try { port = await prompt('Enter port number e.g 8000, 5500'); }
    catch (e) { return; }
    if (!port) return;
    try {
      const term = await terminal.create({ name: 'Run Ngrok' });
      await terminal.write(term.id, `ngrok http ${port} \r\n`);
    } catch (error) { toast?.('Error: ' + String(error)); }
  }

  async checkVersion(): Promise<void> {
    try {
      const term = await terminal.create({ name: 'Check Version' });
      await terminal.write(term.id, "ngrok version \r\n");
    } catch (error) { toast?.('Error: ' + String(error)); }
  }

  async configureNgrok(): Promise<void> {
    let token: string | null;
    try { token = await prompt('Enter your ngrok authtoken'); }
    catch (e) { return; }
    if (!token) return;
    try {
      const term = await terminal.create({ name: 'Configure Ngrok' });
      await terminal.write(term.id, `ngrok config add-authtoken ${token} \r\n`);
      await terminal.write(term.id, 'exit \r\n');
      toast?.('Authtoken configured!');
    } catch (error) { toast?.('Error: ' + String(error)); }
  }

  async updateNgrok(): Promise<void> {
    try {
      const term = await terminal.create({ name: 'Update Ngrok' });
      // Re-download the latest stable ARM64 agent so updates also work on older
      // binaries whose self-update endpoint (update.equinox.io) is no longer used.
      await terminal.write(term.id, 'apk update && apk add wget && wget https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-linux-arm64.tgz -O ngrok.tgz && tar xvzf ngrok.tgz && mv -f ngrok /usr/local/bin/ngrok && rm ngrok.tgz\r\n');
      await terminal.write(term.id, 'ngrok version\r\n');
      await terminal.write(term.id, 'exit \r\n');
      toast?.('Updating ngrok to latest stable...');
    } catch (error) { toast?.('Error: ' + String(error)); }
  }

  async uninstallNgrok(): Promise<void> {
    let confirmed: boolean;
    try { confirmed = await confirm('Uninstall ngrok?', 'Are you sure?'); }
    catch (e) { return; }
    if (!confirmed) return;
    try {
      const term = await terminal.create({ name: 'Uninstall Ngrok' });
      await terminal.write(term.id, 'rm /usr/local/bin/ngrok && echo "Ngrok uninstalled" \r\n');
      await terminal.write(term.id, 'exit \r\n');
      toast?.('Ngrok uninstalled.');
    } catch (error) { toast?.('Error: ' + String(error)); }
  }

  async destroy(): Promise<void> {
    if (this.sideBtn) {
      this.sideBtn.hide();
      this.sideBtn = null;
    }

    const commands = this.commandApi;
    if (commands) {
      try {
        this.registeredCommands.forEach(cmd => commands.remove(cmd.name));
      } catch (e) { console.error('Ngrok: command removal failed', e); }
    }
    this.registeredCommands = [];
    this.commandApi = null;
  }
}

if ((window as Window & { acode?: AcodeModule }).acode) {
  const ngrokPlugin = new NgrokPlugin();
  acode.setPluginInit(plugin.id, async (baseUrl: string, $page: unknown, { cacheFileUrl, cacheFile, firstInit }: { cacheFileUrl: string; cacheFile: unknown; firstInit: boolean }) => {
    ngrokPlugin.init(baseUrl, firstInit);
  });
  acode.setPluginUnmount(plugin.id, () => ngrokPlugin.destroy());
}

export {};
