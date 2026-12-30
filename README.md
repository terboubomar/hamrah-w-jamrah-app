# hamrah-w-jamrah-app

Ordering app (iPhone and Android) and cashier screen for حمرة وجمرة, charcoal shawarma in Qatif.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/a197e743-4db2-4ab9-8761-d7f9b2e2dd7f).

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

## How it works

| Part | Where |
| --- | --- |
| Customer app (iPhone and Android) | `expo/` |
| Cashier screen (branch staff) | website home page, `src/components/cashier.tsx` |
| Order rules and prices | `src/lib/orders.ts`, `src/lib/orders.server.ts` |
| Moyasar payments and refunds | `src/lib/moyasar.server.ts` |
| Sign-in by SMS code | `src/lib/sign-in.server.ts`, `src/lib/onesignal.server.ts` |
| Routes the app calls | `src/routes/api/public/` |
| Database, to apply through Lovable | `database/schema.sql` |
| First menu, from the brand's HungerStation page | `database/menu.sql` |

The app holds no keys. The server prices every order from the live menu and asks Moyasar whether it was paid.
An order reaches the cashier only after payment.

Secrets needed in Lovable (never in this repo, which is public): `MOYASAR_SECRET_KEY` for payments, and
`ONESIGNAL_APP_ID` and `ONESIGNAL_API_KEY` for sign-in codes (`ONESIGNAL_SMS_FROM` too with several sender names).
Sign-in appears in the app once both OneSignal secrets are set. Create `phone_codes` from `database/schema.sql` first.

Checks: `bun run test`, `bun run build`, and in `expo/`: `bun run typecheck`, `bun run lint`.
