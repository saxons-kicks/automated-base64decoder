# Verificação — Automated Base64 Decoder

Ambiente: Windows, Node v24.16.0 disponível. Um carregamento ao vivo em Chrome
headless **não** foi executado neste ambiente (sem navegador disponível aqui);
os itens abaixo marcados como "executado" rodaram de fato via Node.

## 1. manifest.json parseia como JSON — EXECUTADO ✅

```
node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8'))"
=> manifest: valid json
```

## 2. Todos os arquivos referenciados no manifest existem — EXECUTADO ✅

Caminhos checados no disco (content script, css, service worker, 3 ícones):

```
OK   src/content.js
OK   src/tooltip.css
OK   src/background.js
OK   icons/icon16.png
OK   icons/icon48.png
OK   icons/icon128.png
```

Assinatura PNG válida confirmada:

```
icon16:  valid PNG signature (95 bytes)
icon48:  valid PNG signature (151 bytes)
icon128: valid PNG signature (349 bytes)
```

## 3. Sintaxe dos scripts — EXECUTADO ✅

```
node --check src/background.js  => background.js: ok
node --check src/content.js     => content.js: ok
```

## 4. Lógica de decodificação (snippet standalone) — EXECUTADO ✅

`tools/decode-check.js` replica o mesmo algoritmo do content.js
(atob → Uint8Array → TextDecoder('utf-8', {fatal:true}) → checagem de
imprimibilidade). Saída real:

```
"aHR0cHM6Ly9leGFtcGxlLmNvbQ==" => {"ok":true,"text":"https://example.com"}
"b2zDoQ=="                     => {"ok":true,"text":"olá"}
"U8OjbyBQYXVsbyAtIGHDp8OjbyE=" => {"ok":true,"text":"São Paulo - ação!"}
"hello world"                  => {"ok":false}
"bm90X2EgdXJs"                 => {"ok":true,"text":"not_a url"}
```

- `aHR0cHM6Ly9leGFtcGxlLmNvbQ==` decodifica exatamente para
  `https://example.com` (confirmado).
- Strings UTF-8 com acentos (`olá`, `São Paulo - ação!`) saem com os
  caracteres multibyte corretos (confirmado).
- Texto com espaço (`hello world`) é corretamente rejeitado como não-Base64.

## 5. O que foi verificado por execução vs. apenas estaticamente

- **Por execução (Node):** parse do JSON do manifest; existência de todos os
  arquivos referenciados; assinatura PNG dos ícones; `node --check` dos dois
  scripts; algoritmo de decodificação com saída real conferida.
- **Apenas estático (não executado ao vivo aqui):** carregamento "unpacked" em
  Chrome/Edge e o comportamento de interface (tooltip aparecendo ao segurar
  Ctrl, botões Abrir/Copiar, posicionamento, mensagem de erro em pt-BR). Isso
  depende de um navegador real, indisponível neste ambiente. O procedimento de
  teste manual está documentado no README e no plano (passo 6).
```
