# Sync face controls with the live GPU session

## What will change
- Uploading or clicking a Face Library image selects it as the active source face and reflects that same face in the Face Transformation panel.
- While the GPU session is live, replace the "Awaiting integration" and "GPU engine not connected" messages with real connected/processing status and live FPS/latency.
- Send Strength, Blending, Preserve expression, and Quality changes over the active WebSocket. Quality updates both browser capture and worker JPEG output; worker acknowledgements drive the "applied" status.
- Add the matching worker protocol handler and validated settings updates. The existing engine will receive Strength immediately; Blending and Preserve expression remain explicitly labelled as unsupported by the current model rather than being presented as visually applied.
- If the selected face changes while live, make the panel show that a restart is required and provide a clear "Restart with selected face" action, so selection never falsely implies the worker already changed its source image.

## Verification
- Add protocol and state tests for update messages, acknowledgements, validation, and live selection/status behavior.
- Exercise the controls in the browser with a local fake GPU WebSocket server, including a live settings update and face-selection restart flow.
- Run the relevant tests and check the preview build; a real RunPod GPU session remains dependent on the deployed worker image and GPU configuration.
