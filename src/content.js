// Content script do "Automated Base64 Decoder".
//
// Comportamento: enquanto houver uma seleção de texto não vazia na página E
// o usuário mantiver a tecla Ctrl pressionada, decodifica o texto selecionado
// de Base64 e mostra um tooltip perto da seleção com o resultado.
//
// - URL válida (http/https): link clicável + 3 botões
//   (Abrir em nova aba, Copiar, Abrir + copiar).
// - Texto comum: o texto decodificado + botão Copiar.
// - Base64 inválido / não imprimível: mensagem "Seleção não é um Base64 válido".
//
// Todos os caminhos são protegidos por try/catch para que uma seleção ruim
// nunca lance exceção. Rótulos em pt-BR.

(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Estado
  // ---------------------------------------------------------------------------
  var ctrlHeld = false; // Ctrl está pressionado agora?
  var tooltipEl = null; // elemento do tooltip (criado sob demanda)
  var debounceTimer = null; // timer do debounce de selectionchange
  var DEBOUNCE_MS = 120;

  // ---------------------------------------------------------------------------
  // Decodificação / validação de Base64
  // ---------------------------------------------------------------------------

  // Charset padrão + URL-safe, com padding "=" opcional.
  var BASE64_RE = /^[A-Za-z0-9+/\-_]+={0,2}$/;

  /**
   * Tenta decodificar `raw` como Base64 (UTF-8).
   * Retorna { ok: true, text } em sucesso ou { ok: false } em qualquer falha.
   */
  function decodeBase64(raw) {
    try {
      if (typeof raw !== 'string') return { ok: false };
      var s = raw.trim();

      // Precisa de pelo menos 4 chars úteis para ser um bloco Base64.
      if (s.length < 4) return { ok: false };

      // Charset: só caracteres válidos de Base64 (padrão ou URL-safe).
      if (!BASE64_RE.test(s)) return { ok: false };

      // Normaliza URL-safe para o alfabeto padrão.
      var normalized = s.replace(/-/g, '+').replace(/_/g, '/');

      // Padding para múltiplo de 4.
      var mod = normalized.length % 4;
      if (mod === 1) return { ok: false }; // nunca é Base64 válido
      if (mod === 2) normalized += '==';
      else if (mod === 3) normalized += '=';

      // atob gera uma "binary string" (Latin-1).
      var binary = atob(normalized);

      // Converte para bytes e decodifica como UTF-8 estrito.
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      // fatal:true lança em UTF-8 inválido — serve como filtro de "lixo".
      var decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

      if (decoded.length === 0) return { ok: false };

      // Checagem de imprimibilidade: rejeita se houver muitos caracteres de
      // controle (exceto tab/newline/carriage return).
      var controlCount = 0;
      for (var j = 0; j < decoded.length; j++) {
        var code = decoded.charCodeAt(j);
        var isAllowedControl = code === 9 || code === 10 || code === 13;
        if ((code < 32 && !isAllowedControl) || code === 127) {
          controlCount++;
        }
      }
      if (controlCount / decoded.length >= 0.15) return { ok: false };

      return { ok: true, text: decoded };
    } catch (_e) {
      return { ok: false };
    }
  }

  /** Retorna true se `str` for uma URL http/https válida. */
  function isHttpUrl(str) {
    try {
      var u = new URL(str);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch (_e) {
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Área de transferência
  // ---------------------------------------------------------------------------

  /** Copia `text` com fallback para execCommand. */
  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(function () {
          fallbackCopy(text);
        });
        return;
      }
    } catch (_e) {
      // cai no fallback
    }
    fallbackCopy(text);
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (_e) {
      // Nada mais a fazer — nunca lança.
    }
  }

  /** Pede ao service worker para abrir a URL em uma nova aba. */
  function openInNewTab(url) {
    try {
      chrome.runtime.sendMessage({ type: 'OPEN_TAB', url: url }, function () {
        // Ignora erros/resposta: a aba abre no service worker.
        void chrome.runtime.lastError;
      });
    } catch (_e) {
      // Contexto da extensão indisponível — ignora silenciosamente.
    }
  }

  // ---------------------------------------------------------------------------
  // Tooltip
  // ---------------------------------------------------------------------------

  function removeTooltip() {
    try {
      if (tooltipEl && tooltipEl.parentNode) {
        tooltipEl.parentNode.removeChild(tooltipEl);
      }
    } catch (_e) {
      // ignora
    }
    tooltipEl = null;
  }

  function makeButton(label, onClick) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'b64d-btn';
    btn.textContent = label;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      try {
        onClick(btn);
      } catch (_err) {
        // nunca propaga
      }
    });
    // Impede que o mousedown no botão limpe a seleção/feche o tooltip.
    btn.addEventListener('mousedown', function (e) {
      e.preventDefault();
    });
    return btn;
  }

  /** Feedback visual rápido no botão após uma ação. */
  function flashButton(btn, label) {
    try {
      var original = btn.textContent;
      btn.textContent = label;
      btn.classList.add('b64d-ok');
      setTimeout(function () {
        try {
          btn.textContent = original;
          btn.classList.remove('b64d-ok');
        } catch (_e) {}
      }, 1200);
    } catch (_e) {}
  }

  /**
   * Constrói e exibe o tooltip com o conteúdo apropriado.
   * mode: 'url' | 'text' | 'error'
   */
  function buildTooltip(mode, value, rect) {
    removeTooltip();

    var el = document.createElement('div');
    el.className = 'b64d-tooltip';
    // Impede que cliques dentro do tooltip borbulhem e fechem a seleção.
    el.addEventListener('mousedown', function (e) {
      e.stopPropagation();
    });

    if (mode === 'error') {
      var err = document.createElement('div');
      err.className = 'b64d-error';
      err.textContent = 'Seleção não é um Base64 válido';
      el.appendChild(err);
    } else if (mode === 'url') {
      var content = document.createElement('div');
      content.className = 'b64d-content';
      var link = document.createElement('a');
      link.className = 'b64d-link';
      link.href = value;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = value;
      link.addEventListener('click', function (e) {
        // Deixa o clique no link abrir normalmente, mas evita fechar o tooltip.
        e.stopPropagation();
      });
      content.appendChild(link);
      el.appendChild(content);

      var actions = document.createElement('div');
      actions.className = 'b64d-actions';
      actions.appendChild(
        makeButton('Abrir em nova aba', function () {
          openInNewTab(value);
        })
      );
      actions.appendChild(
        makeButton('Copiar', function (btn) {
          copyText(value);
          flashButton(btn, 'Copiado!');
        })
      );
      actions.appendChild(
        makeButton('Abrir + copiar', function (btn) {
          openInNewTab(value);
          copyText(value);
          flashButton(btn, 'Feito!');
        })
      );
      el.appendChild(actions);
    } else {
      // modo texto
      var textContent = document.createElement('div');
      textContent.className = 'b64d-content';
      textContent.textContent = value;
      el.appendChild(textContent);

      var textActions = document.createElement('div');
      textActions.className = 'b64d-actions';
      textActions.appendChild(
        makeButton('Copiar', function (btn) {
          copyText(value);
          flashButton(btn, 'Copiado!');
        })
      );
      el.appendChild(textActions);
    }

    document.body.appendChild(el);
    tooltipEl = el;
    positionTooltip(el, rect);
  }

  /** Posiciona o tooltip perto do rect, mantendo-o dentro da viewport. */
  function positionTooltip(el, rect) {
    try {
      var margin = 8;
      var vw = document.documentElement.clientWidth;
      var vh = document.documentElement.clientHeight;
      var tw = el.offsetWidth;
      var th = el.offsetHeight;

      // Preferência: abaixo da seleção.
      var top = rect.bottom + margin;
      if (top + th > vh) {
        // Sem espaço abaixo — tenta acima.
        top = rect.top - th - margin;
      }
      if (top < margin) top = margin;
      if (top + th > vh - margin) top = Math.max(margin, vh - th - margin);

      var left = rect.left;
      if (left + tw > vw - margin) left = vw - tw - margin;
      if (left < margin) left = margin;

      el.style.top = top + 'px';
      el.style.left = left + 'px';
    } catch (_e) {
      // posicionamento é "best effort"
    }
  }

  // ---------------------------------------------------------------------------
  // Orquestração: mostra o tooltip quando Ctrl + seleção estão ativos
  // ---------------------------------------------------------------------------

  function getSelectionInfo() {
    try {
      var sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
      var text = sel.toString();
      if (!text || !text.trim()) return null;
      var rect = sel.getRangeAt(0).getBoundingClientRect();
      // Alguns casos (seleção em input/áreas estranhas) dão rect zerado.
      if (!rect || (rect.width === 0 && rect.height === 0)) return null;
      return { text: text, rect: rect };
    } catch (_e) {
      return null;
    }
  }

  function showIfReady() {
    try {
      if (!ctrlHeld) {
        removeTooltip();
        return;
      }
      var info = getSelectionInfo();
      if (!info) {
        removeTooltip();
        return;
      }

      var result = decodeBase64(info.text);
      if (!result.ok) {
        buildTooltip('error', null, info.rect);
        return;
      }

      if (isHttpUrl(result.text)) {
        buildTooltip('url', result.text, info.rect);
      } else {
        buildTooltip('text', result.text, info.rect);
      }
    } catch (_e) {
      // Qualquer imprevisto: garante que não sobra tooltip quebrado.
      removeTooltip();
    }
  }

  // ---------------------------------------------------------------------------
  // Eventos
  // ---------------------------------------------------------------------------

  document.addEventListener(
    'keydown',
    function (e) {
      if (e.key === 'Control') {
        if (!ctrlHeld) {
          ctrlHeld = true;
          showIfReady();
        }
      }
    },
    true
  );

  document.addEventListener(
    'keyup',
    function (e) {
      if (e.key === 'Control') {
        ctrlHeld = false;
        removeTooltip();
      }
    },
    true
  );

  // Se a janela perde o foco, não dá para confiar no estado do Ctrl.
  window.addEventListener('blur', function () {
    ctrlHeld = false;
    removeTooltip();
  });

  document.addEventListener('selectionchange', function () {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      showIfReady();
    }, DEBOUNCE_MS);
  });

  // Reposiciona/fecha ao rolar: o rect da seleção muda com o scroll.
  window.addEventListener(
    'scroll',
    function () {
      if (!tooltipEl) return;
      var info = getSelectionInfo();
      if (ctrlHeld && info) {
        positionTooltip(tooltipEl, info.rect);
      } else {
        removeTooltip();
      }
    },
    true
  );
})();
