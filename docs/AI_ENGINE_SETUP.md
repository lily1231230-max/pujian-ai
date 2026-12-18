# 谱见 AI — Mirelo Audio-to-MIDI 2 integration

## Current implementation

The Cloudflare Worker now integrates the documented Mirelo Audio-to-MIDI 2 async API:

- `GET /api/health`: reports whether `MIRELO_API_KEY` is configured.
- `GET /api/preflight?duration_ms=...`: requests a non-billable quote from `GET /v2/audio-to-midi/v2/preflight`.
- `POST /api/transcribe`: accepts the browser audio file, creates a Mirelo V2 upload ticket, uploads the bytes, then starts `POST /v2/audio-to-midi/v2/jobs`.
- `GET /api/jobs/:job_id`: polls `GET /v2/audio-to-midi/v2/jobs/{job_id}`.

The UI asks for a cost estimate first. A second click confirms and starts the billable transcription. It then polls the async job and exposes MIDI, MusicXML and PDF/ZIP download links when returned.

## Configure the secret

In Cloudflare Dashboard → Workers & Pages → pujian-ai → Settings → Variables and Secrets → Add variable:

- Type: **Secret**
- Name: `MIRELO_API_KEY`
- Value: your Mirelo API key

Create the key in Mirelo Studio → Settings → API Keys. Copy it when created; it is only shown once. Never put it in frontend code or Git.

## Model behaviour

The integration uses Mirelo's Audio-to-MIDI 2 endpoint. It leaves the instrument list unset so the model can identify and label instruments itself. The current front-end instrument checkboxes are only visual preferences and are not sent as an exhaustive instrument allow-list; sending an incomplete list could suppress parts.

The rhythm selector maps to:
- `performance`: preserve the played timing (default).
- `quantized`: snap to the detected beat grid where reliable.

The request asks for optimized MusicXML and score PDFs. MIDI and structured notes are returned by the transcription job; PDF/ZIP output is optional and may be absent if score engraving cannot be completed.

## Limits, billing and privacy

- Current UI upload limit: 25 MiB.
- Mirelo Audio-to-MIDI 2 list price: 10 credits per second, with exact quote returned by preflight; actual charge uses the audio duration measured by Mirelo.
- A 4:38 recording is approximately 2,780 credits at list price.
- Mirelo API jobs and uploaded assets have limited retention; save exported files promptly.
- Commercial customer-facing use requires a paid plan or purchased credits under Mirelo's API terms. Check current terms and pricing before public launch.
- Only upload audio you have the rights to process.

## Important deployment note

The API flow has been implemented against Mirelo's published V2 Audio-to-MIDI endpoints. It still needs a live integration test with the user's own API key and an actual test audio file. No API key is stored in this repository, and no transcription has been run or charged by this code change.
