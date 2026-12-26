# Gerador de referências Chibi — Magik Ink

Esta funcionalidade foi criada em uma rota separada para não alterar a loja atual:
`/crie-seu-boneco/`.

## O que já está implementado

- Interface responsiva com a identidade visual preta e dourada da Magik Ink.
- Upload de JPG, PNG ou WEBP com limite de 8 MB.
- Composição individual, casal, casal + pet, família e família + pet.
- Tamanhos e valores de referência alinhados ao cardápio atual da loja.
- Geração de uma prancha horizontal com três vistas: frente, perfil e costas.
- Separação da prancha em três imagens baixáveis no navegador.
- Link para atendimento pelo WhatsApp.
- Worker para manter a chave da API fora do código público.
- Limite inicial de duas prévias por IP a cada 24 horas usando Cloudflare KV.

## Importante antes de publicar

A página estática não consegue gerar imagens sozinha. É necessário implantar o Worker e configurar a chave da API. Enquanto a URL do Worker não for configurada em `app.js`, a página não envia fotos para lugar nenhum e informa que falta configurar o serviço.

### 1. Criar o KV no Cloudflare

No painel Cloudflare, crie um namespace KV chamado, por exemplo, `MAGIKINK_PREVIEW_LIMITS`. Copie o ID e substitua `SUBSTITUIR_PELO_ID_DO_KV` em `wrangler.toml`.

### 2. Configurar e publicar o Worker

Entre na pasta `api` e publique o Worker pelo Wrangler:

```bash
npm install -g wrangler
wrangler login
wrangler kv namespace create PREVIEW_LIMITS
```

Atualize o ID retornado no `wrangler.toml`. Depois configure a chave como segredo, nunca como variável pública:

```bash
wrangler secret put OPENAI_API_KEY
wrangler deploy
```

O Worker usa a Images API de edição, enviando a foto como referência e solicitando uma prancha com três painéis. O modelo padrão é `gpt-image-2.6-sunburst`; pode ser alterado em `OPENAI_IMAGE_MODEL` caso a conta não tenha acesso a esse modelo.

### 3. Configurar a URL na página

Depois do deploy, copie a URL pública do Worker. Em `crie-seu-boneco/app.js`, substitua:

```js
const API_URL = "CONFIGURAR_URL_DO_WORKER";
```

por algo como:

```js
const API_URL = "https://magikink-chibi-api.SEU-SUBDOMINIO.workers.dev";
```

Se configurar um domínio próprio para o Worker, use esse domínio. A rota raiz do Worker já aceita o POST.

### 4. Conferir CORS

A variável `ALLOWED_ORIGINS` precisa conter exatamente os domínios que servirão a página, separados por vírgula. Se o GitHub Pages estiver sendo usado em um domínio `github.io`, acrescente esse domínio durante os testes.

### 5. Testar

- Abra `/crie-seu-boneco/`.
- Envie uma imagem autorizada.
- Teste os cinco tipos de composição.
- Verifique se as três vistas mantêm a mesma aparência.
- Teste os downloads e o WhatsApp.
- Verifique o bloqueio após duas gerações no mesmo IP.

## Privacidade e limites

A foto é enviada à API de imagens para processamento e não é gravada pelo Worker ou no KV. O KV guarda apenas um hash SHA-256 do IP e os horários de uso para aplicar o limite de duas gerações por 24 horas. A política de retenção e processamento do provedor de IA também se aplica.

O limite por KV é uma proteção básica para a primeira versão, não um mecanismo antifraude atômico. Para operação comercial com tráfego relevante, recomendamos migrar a contagem para Durable Objects e adicionar Cloudflare Turnstile.

## Limitação das referências

A IA produz uma prancha artística, não vistas ortográficas garantidas nem um desenho técnico. As três imagens são separadas em faixas iguais no navegador. Antes de usar como base para modelagem, confira se cada painel está alinhado e se os detalhes laterais/traseiros fazem sentido. A fotografia única não revela partes ocultas; a IA pode completá-las por interpretação.
