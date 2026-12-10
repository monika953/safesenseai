# SafeSense AI

Build SafeSense AI, a simple and responsive web app with a clean dashboard. The dashboard must include user login/registration, emergency contact registration, webcam-based drunk/impairment detection, a live confidence percentage, Start/Stop Detection controls, and a clear detection status. When the system detects a high probability of impairment, show an emergency alert with options to cancel or send help. If the user does not respond within 30 seconds, automatically obtain the user's current GPS location and send an SMS to the registered emergency contact containing the user's name, alert message, time, and Google Maps location link. The emergency contact should be able to use the location to reach the user. Store and display basic detection and alert history in the dashboard, including time, confidence level, location, and whether an alert was sent. All these functions must actually work, not just be visual placeholders. Keep the interface simple, fast, and easy to use.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://safesenseai.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/779ddc12-d7d4-4bb9-97d2-7fa6c85d3d78).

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
