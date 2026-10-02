# Automated Base64 Decoder

Extensão de navegador (Chrome/Edge, Manifest V3) que **decodifica automaticamente
texto em Base64 selecionado em qualquer página** enquanto você segura a tecla
**Ctrl**, mostrando o resultado em um tooltip ao lado da seleção.

## O que faz

- Você seleciona um texto em Base64 na página e **segura Ctrl**.
- A extensão valida e decodifica a seleção e mostra um tooltip:
  - **Se o resultado for uma URL** (`http://` ou `https://`): mostra o link
    clicável e três botões:
    - **Abrir em nova aba** — abre a URL em uma nova aba.
    - **Copiar** — copia a URL decodificada.
    - **Abrir + copiar** — faz os dois.
  - **Se for texto comum**: mostra o texto decodificado e um botão **Copiar**.
  - **Se a seleção não for um Base64 válido**: mostra
    `Seleção não é um Base64 válido`.
- Ao soltar o Ctrl, o tooltip desaparece.

A decodificação trata **UTF-8** corretamente (acentos e caracteres multibyte
aparecem certos, ex.: `olá`, `São Paulo - ação!`).

## Como instalar (carregar sem compactação)

1. Abra `chrome://extensions` (ou `edge://extensions` no Edge).
2. Ative o **Modo do desenvolvedor** (canto superior direito).
3. Clique em **Carregar sem compactação** (*Load unpacked*).
4. Selecione a pasta deste projeto
   (`automated-base64decoder`, onde está o `manifest.json`).

A extensão será carregada e passa a funcionar em todas as páginas.

## Como usar

1. Em qualquer página, **selecione** um trecho de texto que seja Base64.
   Exemplo para testar: `aHR0cHM6Ly9leGFtcGxlLmNvbQ==`
2. **Segure Ctrl**. Um tooltip aparece perto da seleção com o resultado
   decodificado (`https://example.com`) e os botões de ação.
3. Use os botões conforme a necessidade e **solte Ctrl** para fechar o tooltip.

## Estrutura

```
automated-base64decoder/
├── manifest.json          # Manifest V3
├── README.md
├── src/
│   ├── content.js         # detecção (Ctrl + seleção), decodificação, tooltip
│   ├── tooltip.css        # estilos do tooltip (isolados com prefixo .b64d-)
│   └── background.js       # service worker: abre URL em nova aba
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── tools/
    ├── generate-icons.js  # regenera os ícones PNG (node tools/generate-icons.js)
    └── decode-check.js    # verificação do algoritmo de decodificação
```

## Permissões

- `clipboardWrite` — para copiar o texto/URL decodificado.
- `tabs` — para o service worker abrir a URL em uma nova aba.

Nenhuma dependência externa, nenhum passo de build: é JavaScript puro,
carregado diretamente como extensão sem compactação.
