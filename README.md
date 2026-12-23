# Diecord 10.1: servidores, voz e vídeo

O Diecord agora conecta pessoas de verdade. Quem abre o mesmo link de sala se vê, se ouve e conversa no chat.

## Como funciona

```
 Navegador A  ⇄  servidor (só "apresenta" as pessoas)  ⇄  Navegador B
      ╰──────────── áudio e vídeo vão DIRETO (WebRTC) ────────────╯
```

- O **`server.js`** é um servidor pequeno em Node.js. Ele entrega o app, cria as salas e repassa os sinais de conexão, o chat, as reações e o estado de cada pessoa (mic, câmera, mão levantada etc.).
- O **áudio e o vídeo não passam pelo servidor**. Eles vão direto de um navegador para o outro, com criptografia (WebRTC). Por isso o servidor gratuito aguenta.
- Cada sala comporta até **8 pessoas** (cada pessoa se conecta com todas as outras).

## O que deixa o app leve

- **Abre na hora.** A página fica guardada no aparelho e aparece antes de o servidor responder. Em segundo plano, o app confere se há versão nova: troca sozinho quando nada está em uso e, no meio de uma chamada, só avisa.
- **Baixa pouco.** O servidor comprime cada arquivo uma vez e guarda na memória. O código (`app.js`) e a fonte levam a versão no endereço, então só são baixados de novo quando mudam. A fonte vem do próprio Diecord, sem depender do Google.
- **Vídeo do tamanho da sala.** Cada pessoa recebe uma cópia do seu vídeo, então a qualidade do envio diminui conforme a sala enche. Quem está com a janela escondida ou no Modo Gaming não recebe vídeo, só o som.
- **Trabalha pouco.** Um relógio só mede a voz de todos, 12 vezes por segundo, e para quando não há ninguém falando ou a janela está escondida.

## O que funciona entre as pessoas

| Recurso | Situação |
|---|---|
| Voz (com cancelamento de eco e supressão de ruído) | ✅ |
| Câmera (troca de câmera e resolução ao vivo) | ✅ |
| Compartilhar tela, com som da guia/sistema | ✅ |
| Soundboard: as outras pessoas **ouvem** os sons | ✅ |
| Chat, reações flutuantes e levantar a mão | ✅ |
| Mixer por pessoa (volume, mudo p/ você, solo, boost até 200%) | ✅ |
| Detecção de quem está falando | ✅ |
| Gravação local da sala (vídeos + áudio de todos) | ✅ |
| Reconexão automática se o servidor cair | ✅ |
| Sala de espera com prévia de câmera e microfone (na primeira vez e em convites; depois, entrada com um clique) | ✅ |
| Entrar com código (ou colando o link) | ✅ |
| Indicador de qualidade da conexão por pessoa | ✅ |
| Mantém a conexão viva durante a chamada | ✅ |
| Instalar como app (PWA) | ✅ |
| Entrada só com o nome e a senha de um servidor | ✅ |
| Servidores criados e ajustados só pelo administrador | ✅ |
| Salas de áudio com nome, símbolo e limite, criadas pelo administrador | ✅ |
| Patch do administrador (texto, símbolo, cor e estilo) ao lado do nome | ✅ |
| Canais de texto com histórico (permanente com banco de dados; veja abaixo) | ✅ |
| Anexos de até 5 MB, mensagens fixadas, lista de quem está online | ✅ |
| Avisos de mensagem nova (som e aviso do aparelho) | ✅ |
| Assistir juntos: YouTube e TikTok sincronizados, com fila | ✅ |
| Modo Gaming | ✅ |

---

## 1) Testar no seu computador (5 minutos)

1. Instale o **Node.js 18 ou mais novo**: https://nodejs.org (versão LTS).
2. Descompacte o `diecord.zip`, abra o terminal na pasta `diecord` e rode:
   ```bash
   npm install
   npm start
   ```
3. Abra **http://localhost:3000** em duas abas (ou em dois navegadores). Use nomes diferentes. Pronto, vocês estão na mesma sala.

> Câmera e microfone só funcionam em `localhost` ou em `https://`. Para testar com o celular, faça o deploy (passo 2).

## 2) Colocar na internet de graça (Render)

O GitHub Pages **não roda servidor**, então o Diecord vai para o **Render**, que tem plano gratuito e já entrega `https://`.

1. Crie um repositório novo no GitHub (ex.: `Ler0X1/diecord`) e envie **todo o conteúdo da pasta**. Pode enviar pela página do GitHub, arrastando os arquivos. Não envie a pasta `node_modules`.
2. Entre em https://render.com, faça login com o GitHub e clique em **New → Blueprint**.
3. Escolha o repositório `diecord`. O Render lê o arquivo `render.yaml` e configura tudo sozinho. Clique em **Apply**.
4. Em uns 2 minutos sai um endereço como `https://diecord-xxxx.onrender.com`. Mande esse link (com `?room=código`) para quem você quiser chamar.

**Atenção ao plano gratuito:** depois de 15 minutos sem uso, o Render "dorme". O primeiro acesso seguinte demora uns 30–60 segundos para acordar. Depois disso fica normal.

## 3) Chamadas pelo 4G / redes de empresa (TURN), recomendado

Na maioria das redes Wi-Fi a conexão direta funciona. Já operadoras de celular e redes corporativas às vezes bloqueiam a conexão direta. Nesse caso é preciso um servidor **TURN** para retransmitir o áudio e o vídeo. A Metered (Open Relay) oferece 20 GB por mês grátis:

1. Crie uma conta gratuita em https://dashboard.metered.ca/signup (não pede cartão).
2. No painel, abra **TURN Server** e copie o link de credenciais. Ele tem este formato:
   `https://SEUAPP.metered.live/api/v1/turn/credentials?apiKey=SUA_CHAVE`
3. No Render, abra o serviço `diecord` → **Environment** → **Add Environment Variable**:
   - Nome: `METERED_TURN_URL`
   - Valor: o link que você copiou
   (ou, se preferir separado: `METERED_APP` = nome do app, ex. `diecord`, e `METERED_API_KEY` = a chave)
4. Salve. O Render reinicia sozinho. Para conferir, abra `https://diecord.onrender.com/health`: deve aparecer `"turn": true`.

(Também dá para usar outro provedor de TURN com `TURN_URLS`, `TURN_USERNAME` e `TURN_CREDENTIAL`.)

## Configurações opcionais (variáveis de ambiente)

| Variável | Para quê | Padrão |
|---|---|---|
| `PORT` | Porta do servidor | `3000` |
| `MAX_PER_ROOM` | Máximo de pessoas por sala | `8` |
| `METERED_TURN_URL` | Link de credenciais TURN da Metered/Open Relay (recomendado) | — |
| `METERED_APP`, `METERED_API_KEY` | Alternativa ao link: nome do app Metered e a chave da API | — |
| `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` | Outro servidor TURN qualquer | — |
| `ALLOWED_ORIGINS` | Só se o app ficar em outro domínio (ex.: GitHub Pages). Separe por vírgula | — |

### Deixar o app no GitHub Pages e o servidor no Render (opcional)
1. No `app.js`, procure `const DIECORD_SERVER = '';` e coloque o endereço do Render, por exemplo `'https://diecord-xxxx.onrender.com'`.
2. No Render, defina `ALLOWED_ORIGINS=https://ler0x1.github.io`.
3. Publique o `index.html`, `app.js`, `inter.woff2`, `manifest.webmanifest`, `sw.js` e os ícones no GitHub Pages.

## Estrutura

```
diecord/
├─ server.js          ← servidor de sinalização (salas, chat, sinais WebRTC)
├─ db.js              ← histórico permanente (PostgreSQL), opcional
├─ package.json       ← dependências: ws e pg
├─ render.yaml        ← deploy automático no Render
├─ index.html         ← as telas e o visual
├─ app.js             ← o funcionamento do app
├─ inter.woff2        ← a fonte (Inter, licença SIL Open Font 1.1)
└─ manifest.webmanifest, sw.js, icon-192.png, icon-512.png  ← instalação (PWA)
```

## Limites conhecidos
- A conexão em malha funciona bem até umas 6–8 pessoas. Para salas maiores seria preciso um servidor de mídia (SFU, ex.: LiveKit ou mediasoup).
- O chat de dentro da chamada não é salvo: quem entra depois só vê as mensagens novas. As mensagens dos canais de texto ficam guardadas.

## Administrador e banco de dados

No Render, em **Environment**, crie as variáveis:

- `SENHA_ADMIN`: a senha do administrador, com 8 caracteres ou mais. Na tela inicial, toque em "Sou o administrador" para usá-la. Só com ela dá para criar servidores. Sem essa variável, uma senha nova é sorteada a cada início e aparece nos **Logs**.
- `DATABASE_URL`: o endereço (connection string) de um banco PostgreSQL. O plano gratuito do Neon (https://neon.com) serve. As tabelas são criadas sozinhas. **Sem essa variável, os servidores e as mensagens somem quando o servidor reinicia, e ninguém consegue entrar até você criar os servidores de novo.**

Como o acesso funciona:

- Cada pessoa informa nome, foto (opcional), servidor e senha. Ela só enxerga o servidor em que entrou.
- Trocar a senha de um servidor tira todos na hora. Todos entram de novo com a senha nova.
- Quem é removido ainda sabe a senha. Para impedir a volta, troque a senha também.
- As senhas dos servidores ficam guardadas embaralhadas (scrypt). Depois de várias tentativas erradas, a entrada fica bloqueada por 10 minutos.
