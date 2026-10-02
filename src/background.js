// Service worker (Manifest V3) do "Automated Base64 Decoder".
//
// Responsabilidade única: abrir uma URL decodificada em uma nova aba.
// O content script roteia o "abrir em nova aba" por aqui porque chamar
// window.open a partir de um content script pode ser bloqueado por popup
// blockers; chrome.tabs.create no service worker é o caminho confiável no MV3.

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  try {
    if (!message || message.type !== 'OPEN_TAB') {
      // Mensagem não é para nós — não respondemos.
      return false;
    }

    // Revalida a URL no lado do service worker (nunca confie só no remetente).
    let url;
    try {
      url = new URL(message.url);
    } catch (_e) {
      sendResponse({ ok: false, error: 'URL inválida' });
      return true;
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      sendResponse({ ok: false, error: 'Protocolo não permitido' });
      return true;
    }

    chrome.tabs.create({ url: url.href }, () => {
      if (chrome.runtime.lastError) {
        sendResponse({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        sendResponse({ ok: true });
      }
    });

    // Resposta assíncrona: mantém o canal aberto.
    return true;
  } catch (err) {
    try {
      sendResponse({ ok: false, error: String(err) });
    } catch (_e) {
      // Canal já fechado — ignora.
    }
    return true;
  }
});
