let audioContext: AudioContext | null = null;

/** Dos tonos cortos; no necesita archivo de sonido. */
export function playReservationChime(): void {
    try {
        audioContext ??= new AudioContext();
        const ctx = audioContext;
        void ctx.resume();
        [880, 1175].forEach((frequency, i) => {
            const start = ctx.currentTime + i * 0.22;
            const oscillator = ctx.createOscillator();
            const gain = ctx.createGain();
            oscillator.frequency.value = frequency;
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
            oscillator.connect(gain).connect(ctx.destination);
            oscillator.start(start);
            oscillator.stop(start + 0.5);
        });
    } catch (err) {
        console.warn("No se pudo reproducir el aviso de reserva:", err);
    }
}
