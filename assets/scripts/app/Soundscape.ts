import { AudioClip, AudioSource, Game, Node, game, resources } from 'cc';

export type Cue = 'select' | 'board' | 'door' | 'depart' | 'arrive' | 'success' | 'reject' | 'undo' | 'hint';

/** 第一次玩家操作后启用音频；后台时暂停园区配乐。 */
export class Soundscape {
    private readonly effects: AudioSource;
    private readonly music: AudioSource;
    private readonly clips = new Map<string, AudioClip>();
    private active = false;
    private visible = true;
    private alive = true;

    constructor(root: Node, public soundOn: boolean, public musicOn: boolean) {
        const soundtrack = new Node('GardenMusic');
        root.addChild(soundtrack);
        this.music = soundtrack.addComponent(AudioSource);
        this.music.loop = true;
        this.music.volume = .25;
        const cues = new Node('StationSounds');
        root.addChild(cues);
        this.effects = cues.addComponent(AudioSource);
        for (const name of ['select','board','door','depart','arrive','success','reject','undo','hint','garden-theme']) {
            resources.load('audio/' + name, AudioClip, (error, clip) => {
                if (error || !this.alive) return;
                this.clips.set(name, clip);
                if (name === 'garden-theme') {
                    this.music.clip = clip;
                    this.syncMusic();
                }
            });
        }
        game.on(Game.EVENT_HIDE, this.hide, this);
        game.on(Game.EVENT_SHOW, this.show, this);
    }

    unlock(): void {
        this.active = true;
        this.syncMusic();
    }

    cue(name: Cue): void {
        const clip = this.clips.get(name);
        if (this.alive && this.soundOn && this.visible && this.active && clip)
            this.effects.playOneShot(clip, name === 'board' ? .36 : .54);
    }

    syncMusic(): void {
        if (!this.music.clip) return;
        if (this.active && this.visible && this.musicOn) {
            if (!this.music.playing) this.music.play();
        } else if (this.music.playing) this.music.pause();
    }

    private hide(): void { this.visible = false; this.syncMusic(); }
    private show(): void { this.visible = true; this.syncMusic(); }

    destroy(): void {
        this.alive = false;
        game.off(Game.EVENT_HIDE, this.hide, this);
        game.off(Game.EVENT_SHOW, this.show, this);
        this.music.stop();
        this.effects.stop();
    }
}
