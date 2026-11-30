# 020 — Push notifications: dispatch received (backend spec)

The mobile app (Expo) already registers devices and handles taps. The backend needs a
**fully independent `push` module** that stores push tokens and notifies users with
specific roles when a dispatch is received.

## 0. Ground rules (no changes to working code)

- **No edits** to existing controllers, services, routes or Prisma models (`User`, `Dispatch`, …).
- The module only **reads** existing tables; it writes only to its **own** tables.
- Integration is 2 lines in the app entry (mount router + start worker). Removing those
  2 lines fully disables the feature.
- If the module crashes or Expo is down, the rest of the API is unaffected (all errors are caught inside the module).

## 1. How it detects "dispatch received" without touching receive logic

A small **poller** inside the module runs every 30 s:

1. Reads dispatches with `status = 'RECEIVED'` updated since the last run (read-only query).
2. Skips the ones already in its own `push_dispatch_notifications` table (idempotent — never notifies twice, survives restarts and multiple instances).
3. Sends the push, then records the dispatch id.

Delay is ≤ 30 s, which is fine for this use case. No triggers, no hooks in existing code.

## 2. Data model (new models only — `User`/`Dispatch` untouched)

Add to `schema.prisma` (no `@relation`, so existing models don't change):

```prisma
model PushToken {
  id          Int      @id @default(autoincrement())
  user_id     Int      // plain FK value, intentionally no relation to keep User untouched
  token       String   @unique // "ExponentPushToken[xxxxxxxx]"
  platform    String   // "ios" | "android"
  device_name String?
  app_version String?
  created_at  DateTime @default(now())
  updated_at  DateTime @updatedAt

  @@index([user_id])
  @@map("push_tokens")
}

model PushDispatchNotification {
  dispatch_id Int      @id
  sent_at     DateTime @default(now())
  recipients  Int      @default(0)

  @@map("push_dispatch_notifications")
}
```

```bash
npx prisma migrate dev --name add_push_module   # only CREATE TABLE statements
npm i expo-server-sdk
```

Review the generated migration: it must contain only `CREATE TABLE` / `CREATE INDEX` for the two new tables.

## 3. Folder layout

```
src/modules/push/
  index.ts            # exports pushRouter + startPushModule()
  push.config.ts      # env parsing
  push.routes.ts      # POST/DELETE /push-tokens
  push.tokens.ts      # token upsert/delete/lookup
  push.sender.ts      # Expo send + dead-token cleanup
  push.dispatch-watcher.ts  # poller for received dispatches
```

## 4. Configuration (env)

```
PUSH_ENABLED=true
PUSH_DISPATCH_RECEIVED_ROLES=ROOT,ADMINISTRATOR,MANAGER
PUSH_POLL_INTERVAL_MS=30000
EXPO_ACCESS_TOKEN=            # optional (Expo "enhanced push security")
```

## 5. Endpoints (authenticated with the existing auth middleware — reused, not modified)

### `POST /api/v1/push-tokens`

```json
{
  "token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
  "platform": "ios",
  "device_name": "iPhone de Juan",
  "app_version": "1.0.0"
}
```

Upsert by `token`, set `user_id` = current user. Response `204`.

### `DELETE /api/v1/push-tokens`

```json
{ "token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]" }
```

Delete only if owned by current user. Response `204` (also when not found).

## 6. Payload (contract with the app — do not change keys)

```json
{
  "to": "ExponentPushToken[xxxxxxxx]",
  "title": "Dispatch #123 received",
  "body": "Agencia Miami · 48 parcels · 612 lbs",
  "sound": "default",
  "channelId": "dispatches",
  "data": { "type": "dispatch_received", "dispatch_id": 123 }
}
```

- `data.type` exactly `"dispatch_received"`; `data.dispatch_id` is a number.
- Tapping opens `/dispatches/details?id=123` in the app.

## 7. Reference implementation

> Adjust field names marked `// ADJUST` to the real schema (they're read-only lookups).

`push.config.ts`

```ts
const list = (v?: string): string[] => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export const pushConfig = {
  enabled: process.env.PUSH_ENABLED === "true",
  dispatchReceivedRoles: list(process.env.PUSH_DISPATCH_RECEIVED_ROLES),
  pollIntervalMs: Number(process.env.PUSH_POLL_INTERVAL_MS ?? 30_000),
  expoAccessToken: process.env.EXPO_ACCESS_TOKEN || undefined,
} as const;
```

`push.tokens.ts`

```ts
import { prisma } from "@/lib/prisma";
import { pushConfig } from "./push.config";

export interface PushTokenInput {
  token: string;
  platform: "ios" | "android";
  device_name?: string | null;
  app_version?: string | null;
}

export const upsertToken = async (userId: number, data: PushTokenInput): Promise<void> => {
  await prisma.pushToken.upsert({
    where: { token: data.token },
    create: { ...data, user_id: userId },
    update: { ...data, user_id: userId },
  });
};

export const deleteToken = async (userId: number, token: string): Promise<void> => {
  await prisma.pushToken.deleteMany({ where: { token, user_id: userId } });
};

/** Read-only lookup on the existing users table. */
export const tokensForRoles = async (excludeUserId?: number | null): Promise<string[]> => {
  const users = await prisma.user.findMany({
    where: {
      role: { name: { in: [...pushConfig.dispatchReceivedRoles] } }, // ADJUST: enum → role: { in: [...] }
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
    select: { id: true },
  });
  if (!users.length) return [];
  const rows = await prisma.pushToken.findMany({
    where: { user_id: { in: users.map((u) => u.id) } },
    select: { token: true },
  });
  return rows.map((r) => r.token);
};
```

`push.sender.ts`

```ts
import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import { prisma } from "@/lib/prisma";
import { pushConfig } from "./push.config";

const expo = new Expo({ accessToken: pushConfig.expoAccessToken });

export const sendPush = async (tokens: string[], message: Omit<ExpoPushMessage, "to">): Promise<number> => {
  const messages = tokens.filter((t) => Expo.isExpoPushToken(t)).map((to) => ({ ...message, to }));
  let sent = 0;
  for (const chunk of expo.chunkPushNotifications(messages)) {
    const tickets = await expo.sendPushNotificationsAsync(chunk);
    const dead = tickets
      .map((t, i) => (t.status === "error" && t.details?.error === "DeviceNotRegistered" ? (chunk[i].to as string) : null))
      .filter((t): t is string => t != null);
    sent += tickets.filter((t) => t.status === "ok").length;
    if (dead.length) await prisma.pushToken.deleteMany({ where: { token: { in: dead } } });
  }
  return sent;
};
```

`push.dispatch-watcher.ts`

```ts
import { prisma } from "@/lib/prisma";
import { pushConfig } from "./push.config";
import { tokensForRoles } from "./push.tokens";
import { sendPush } from "./push.sender";

let lastCheck = new Date(Date.now() - 10 * 60_000); // look back 10 min on boot
let running = false;

const tick = async (): Promise<void> => {
  if (running) return;
  running = true;
  const since = lastCheck;
  lastCheck = new Date();
  try {
    const received = await prisma.dispatch.findMany({
      where: { status: "RECEIVED", updated_at: { gte: since } }, // ADJUST field names if needed
      select: {
        id: true,
        received_parcels_count: true, // ADJUST
        declared_weight: true,        // ADJUST
        received_by_id: true,         // ADJUST / remove if not present
        sender_agency: { select: { name: true } },
      },
    });
    if (!received.length) return;

    const done = await prisma.pushDispatchNotification.findMany({
      where: { dispatch_id: { in: received.map((d) => d.id) } },
      select: { dispatch_id: true },
    });
    const doneIds = new Set(done.map((d) => d.dispatch_id));

    for (const d of received.filter((x) => !doneIds.has(x.id))) {
      // Claim first so parallel instances never double-send (PK conflict = already claimed).
      const claimed = await prisma.pushDispatchNotification
        .create({ data: { dispatch_id: d.id } })
        .then(() => true)
        .catch(() => false);
      if (!claimed) continue;

      const tokens = await tokensForRoles(d.received_by_id);
      const body = [
        d.sender_agency?.name,
        d.received_parcels_count != null ? `${d.received_parcels_count} parcels` : null,
        d.declared_weight ? `${d.declared_weight} lbs` : null,
      ]
        .filter(Boolean)
        .join(" · ");

      const recipients = tokens.length
        ? await sendPush(tokens, {
            title: `Dispatch #${d.id} received`,
            body,
            sound: "default",
            channelId: "dispatches",
            data: { type: "dispatch_received", dispatch_id: d.id },
          })
        : 0;

      await prisma.pushDispatchNotification.update({ where: { dispatch_id: d.id }, data: { recipients } });
    }
  } catch (error) {
    console.error("[push] dispatch watcher failed", error);
  } finally {
    running = false;
  }
};

export const startDispatchWatcher = (): (() => void) => {
  const timer = setInterval(() => void tick(), pushConfig.pollIntervalMs);
  void tick();
  return () => clearInterval(timer);
};
```

`push.routes.ts`

```ts
import { Router } from "express";
import { Expo } from "expo-server-sdk";
import { authenticate } from "@/middlewares/auth"; // ADJUST: existing middleware, reused as-is
import { upsertToken, deleteToken } from "./push.tokens";

export const pushRouter = Router();

pushRouter.post("/push-tokens", authenticate, async (req, res) => {
  const { token, platform, device_name, app_version } = req.body ?? {};
  if (!Expo.isExpoPushToken(token) || !["ios", "android"].includes(platform)) {
    return res.status(400).json({ message: "Invalid push token" });
  }
  try {
    await upsertToken(req.user.id, { token, platform, device_name, app_version });
    res.sendStatus(204);
  } catch (error) {
    console.error("[push] register failed", error);
    res.sendStatus(500);
  }
});

pushRouter.delete("/push-tokens", authenticate, async (req, res) => {
  try {
    if (typeof req.body?.token === "string") await deleteToken(req.user.id, req.body.token);
    res.sendStatus(204);
  } catch (error) {
    console.error("[push] unregister failed", error);
    res.sendStatus(500);
  }
});
```

`index.ts`

```ts
import { pushConfig } from "./push.config";
import { startDispatchWatcher } from "./push.dispatch-watcher";

export { pushRouter } from "./push.routes";

export const startPushModule = (): void => {
  if (!pushConfig.enabled) return;
  startDispatchWatcher();
  console.log("[push] module started");
};
```

## 8. Integration (the only 2 lines added to existing code)

In the app entry (e.g. `src/app.ts` / `src/server.ts`):

```ts
import { pushRouter, startPushModule } from "@/modules/push";

app.use("/api/v1", pushRouter);   // 1
startPushModule();                // 2 (after server.listen)
```

Rollback: remove these 2 lines (tables can stay; they're unused).

## 9. Credentials

- iOS: APNs key configured in EAS (`eas credentials`) — nothing on the server.
- Android: FCM v1 service account uploaded to EAS — nothing on the server.

## 10. Testing

1. Install an EAS build (`preview-apk` / TestFlight). Expo Go on Android doesn't support remote push.
2. Log in with an allowed role, accept the permission prompt → row in `push_tokens`.
3. Receive a dispatch from another account → within ~30 s a notification arrives; tap opens dispatch details.
4. Row appears in `push_dispatch_notifications` with `recipients` count.
5. Manual test without backend: https://expo.dev/notifications with the device token.
