/**
 * scanner.js - Moteur de scan de code-barres pour smartphone Android
 * Utilise l'API native BarcodeDetector avec torche, son et haptique
 */

export class BarcodeScanner {
  constructor(videoElement, onScanCallback) {
    this.video = videoElement;
    this.onScan = onScanCallback;
    this.stream = null;
    this.track = null;
    this.isScanning = false;
    this.hasTorch = false;
    this.torchOn = false;
    this.detector = null;
    this.lastScannedCode = null;
    this.lastScannedTime = 0;
    this.audioCtx = null;
  }

  async init() {
    // Vérifier le support de l'API BarcodeDetector
    if ('BarcodeDetector' in window) {
      try {
        const formats = await BarcodeDetector.getSupportedFormats();
        const supported = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'].filter(f => formats.includes(f));
        this.detector = new BarcodeDetector({ formats: supported.length > 0 ? supported : formats });
      } catch (e) {
        console.warn('BarcodeDetector format check error:', e);
        this.detector = new BarcodeDetector();
      }
    } else {
      console.warn('BarcodeDetector non supporté nativement. Utilisation du mode vidéo standard.');
    }
  }

  async start(facingMode = 'environment') {
    if (this.isScanning) return;

    try {
      const constraints = {
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          focusMode: 'continuous'
        },
        audio: false
      };

      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.video.srcObject = this.stream;
      await this.video.play();

      this.track = this.stream.getVideoTracks()[0];
      this.isScanning = true;

      // Vérifier si la torche (flash) est disponible
      if (this.track && this.track.getCapabilities) {
        const caps = this.track.getCapabilities();
        this.hasTorch = !!caps.torch;
      }

      this._scanLoop();
      return { success: true, hasTorch: this.hasTorch };
    } catch (err) {
      console.error('Erreur démarrage caméra:', err);
      return { success: false, error: err.message };
    }
  }

  stop() {
    this.isScanning = false;
    if (this.torchOn) {
      this.setTorch(false);
    }
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
      this.track = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
  }

  async toggleTorch() {
    if (!this.hasTorch || !this.track) return false;
    const nextState = !this.torchOn;
    return await this.setTorch(nextState);
  }

  async setTorch(state) {
    if (!this.track) return false;
    try {
      await this.track.applyConstraints({
        advanced: [{ torch: state }]
      });
      this.torchOn = state;
      return true;
    } catch (err) {
      console.warn('Impossible d\'activer la torche:', err);
      return false;
    }
  }

  playBeep() {
    try {
      if (!this.audioCtx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.audioCtx = new AudioContext();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }

      // Bip court type caisse de supermarché (1760 Hz - A6, 70ms)
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, this.audioCtx.currentTime);

      gain.gain.setValueAtTime(0.3, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.08);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.08);
    } catch (e) {
      // Ignorer si bloqué par l'OS
    }

    // Vibration haptique Android
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(45);
      } catch (e) {}
    }
  }

  async _scanLoop() {
    if (!this.isScanning) return;

    if (this.detector && this.video.readyState >= 2) {
      try {
        const barcodes = await this.detector.detect(this.video);
        if (barcodes.length > 0) {
          const rawValue = barcodes[0].rawValue.trim();
          const now = Date.now();

          // Anti-rebond : éviter de re-scanner 10 fois le même code par seconde
          if (rawValue !== this.lastScannedCode || (now - this.lastScannedTime) > 2200) {
            this.lastScannedCode = rawValue;
            this.lastScannedTime = now;

            this.playBeep();
            if (this.onScan) {
              this.onScan(rawValue);
            }
          }
        }
      } catch (err) {
        // En cas d'erreur de frame temporaire, continuer
      }
    }

    if (this.isScanning) {
      requestAnimationFrame(() => this._scanLoop());
    }
  }
}
