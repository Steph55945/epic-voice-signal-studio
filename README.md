# Preview Peek Studio

Preview

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://preview-peek-studio.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/039d6dda-f788-4692-bfac-a62dd6ccad08).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```


## JoyAI endpoint configuration

JoyAI is optional and remains separate from the default InSwapper engine. A Super Admin saves its secure WebSocket URL in Admin → Integrations. This endpoint is stored encrypted with the other integration settings and is retrieved only for Super Admin sessions. It does not start or power on the RunPod Pod.

Replace `YOUR_RUNPOD_POD_ID` with the Pod ID for the JoyAI Pod you want to use. To switch Pods, change this environment variable in the app's build/deployment environment and rebuild/redeploy the web app. No source-code edit is needed. The JoyAI Pod must expose HTTP service port `8080`; the Pod must be running for the WebSocket connection to work. Keep the `/ws` path and use `wss://`.

Do not put RunPod API keys or other secrets in this client-side variable. This setting is only the public WebSocket address.
