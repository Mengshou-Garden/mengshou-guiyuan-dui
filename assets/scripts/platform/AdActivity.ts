/** Local product policy, not a statement of the platform's frequency limits. */
export type AdPolicyVariant = 'A' | 'B';
export type AdPolicyReason = 'ready' | 'tutorial' | 'play-time' | 'wins' | 'cooldown' | 'session-cap' | 'fullscreen';
export interface AdActivitySnapshot {
    variant: AdPolicyVariant; remoteExperiment: false; tutorialComplete: boolean;
    effectiveSeconds: number; independentWins: number; interstitialAttempts: number;
    interstitialShown: number; fullscreen: boolean; cooldownRemainingSeconds: number;
    eligible: boolean; reason: AdPolicyReason;
}

export class AdActivity {
    private variant: AdPolicyVariant = 'B';
    private tutorialComplete = false;
    private effectiveSeconds = 0;
    private wins = new Set<string>();
    private attempts = 0;
    private shown = 0;
    private fullscreen = false;
    private lastFullscreenEnd: number | undefined;
    private nativeVisible = false;
    private foreground = true;
    private fullscreenListeners = new Set<(active: boolean) => void>();
    private now: () => number;
    constructor(now: () => number = () => Date.now()) { this.now = now; }

    /** Called with frame time only while gameplay can accept input. No wall-time catch-up. */
    tick(dtSeconds: number, state: { foreground: boolean; interactive: boolean }): void {
        this.foreground = state.foreground;
        if (!state.foreground || !state.interactive || this.fullscreen || !Number.isFinite(dtSeconds)) return;
        this.effectiveSeconds += Math.max(0, Math.min(dtSeconds, 1));
    }
    setTutorialComplete(value: boolean): void { if (value) this.tutorialComplete = true; }
    recordIndependentWin(levelId: string): void {
        if (typeof levelId === 'string' && /^[a-zA-Z0-9_.:-]{1,96}$/.test(levelId)) this.wins.add(levelId);
    }
    /** Explicit local choice only; no remote allocation, user targeting or auto A/B. */
    setVariant(variant: AdPolicyVariant): void { if (variant === 'A' || variant === 'B') this.variant = variant; }
    setForeground(value: boolean): void { this.foreground = value; }
    /** Async loading must recheck this immediately before opening a native view. */
    isForeground(): boolean { return this.foreground; }
    /** Native overlays can retire before a rewarded/interstitial view is opened. */
    observeFullscreen(listener: (active: boolean) => void): () => void {
        this.fullscreenListeners.add(listener);
        try { listener(this.fullscreen); } catch { /* An overlay cannot block gameplay. */ }
        return () => { this.fullscreenListeners.delete(listener); };
    }
    private notifyFullscreen(): void {
        for (const listener of this.fullscreenListeners) { try { listener(this.fullscreen); } catch {} }
    }
    private cooldownSeconds(): number { return this.variant === 'B' ? 240 : 180; }
    private reason(): AdPolicyReason {
        if (this.fullscreen || !this.foreground) return 'fullscreen';
        if (this.variant === 'B' && !this.tutorialComplete) return 'tutorial';
        if (this.variant === 'B' && this.effectiveSeconds < 600) return 'play-time';
        if (this.wins.size < (this.variant === 'B' ? 3 : 2)) return 'wins';
        if (this.shown >= 2) return 'session-cap';
        if (this.lastFullscreenEnd !== undefined && this.now() - this.lastFullscreenEnd < this.cooldownSeconds() * 1000) return 'cooldown';
        return 'ready';
    }
    canShowInterstitial(): boolean { return this.reason() === 'ready'; }
    /** Reservation and exposure accounting are separate: no-fill is never an exposure. */
    beginFullscreen(kind: 'rewarded' | 'interstitial', enforceInterstitialPolicy = true): boolean {
        if (this.fullscreen || !this.foreground) return false;
        if (kind === 'interstitial' && enforceInterstitialPolicy && !this.canShowInterstitial()) return false;
        this.fullscreen = true; this.nativeVisible = false;
        if (kind === 'interstitial') this.attempts++;
        this.notifyFullscreen();
        return true;
    }
    markFullscreenShown(kind: 'rewarded' | 'interstitial'): void {
        if (!this.fullscreen || this.nativeVisible) return;
        this.nativeVisible = true;
        if (kind === 'interstitial') this.shown++;
    }
    endFullscreen(): void {
        if (!this.fullscreen) return;
        this.fullscreen = false; this.nativeVisible = false; this.lastFullscreenEnd = this.now();
        this.notifyFullscreen();
    }
    getSnapshot(): AdActivitySnapshot {
        const reason = this.reason();
        return { variant: this.variant, remoteExperiment: false, tutorialComplete: this.tutorialComplete,
            effectiveSeconds: Math.floor(this.effectiveSeconds), independentWins: this.wins.size,
            interstitialAttempts: this.attempts, interstitialShown: this.shown, fullscreen: this.fullscreen,
            cooldownRemainingSeconds: this.lastFullscreenEnd === undefined ? 0
                : Math.max(0, Math.ceil(this.cooldownSeconds() - (this.now() - this.lastFullscreenEnd) / 1000)),
            eligible: reason === 'ready', reason };
    }
}
export const adActivity = new AdActivity();
