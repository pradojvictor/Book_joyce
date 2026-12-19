// Leitor de código de barras (EAN-13, o do ISBN) pela câmera.
//
// Usa o leitor do próprio navegador quando existe (Chrome no Android e no Mac).
// Nos outros (Safari, iPhone, Firefox), carrega um leitor em WebAssembly (ZXing),
// servido pelo próprio site, só na hora em que a pessoa abre a câmera.

let detectorPromise = null;

export function getBarcodeDetector() {
  detectorPromise ??= createDetector().catch((error) => {
    detectorPromise = null;
    throw error;
  });
  return detectorPromise;
}

async function createDetector() {
  const Native = globalThis.BarcodeDetector;
  if (Native) {
    try {
      const formats = await Native.getSupportedFormats();
      if (formats.includes('ean_13')) return new Native({ formats: ['ean_13'] });
    } catch {
      // segue para o leitor em WebAssembly
    }
  }
  const [{ BarcodeDetector, setZXingModuleOverrides }, { default: wasmUrl }] = await Promise.all([
    import('barcode-detector/ponyfill'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ]);
  setZXingModuleOverrides({ locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) });
  return new BarcodeDetector({ formats: ['ean_13'] });
}

/** Mensagem para quando a câmera não abre. */
export function cameraErrorMessage(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'O site não tem permissão para usar a câmera. Libere nas configurações do navegador ou digite o ISBN abaixo.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Não encontramos uma câmera neste aparelho. Digite o ISBN abaixo.';
    case 'NotReadableError':
      return 'A câmera está sendo usada por outro app. Feche o outro app ou digite o ISBN abaixo.';
    default:
      return 'Não deu para abrir a câmera. Digite o ISBN abaixo.';
  }
}
