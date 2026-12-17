package com.devonsamuel.luminousprecision;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Runs once the user grants notification access (Android Settings). Android
 * shows us every app's notifications; we keep only BCA's that name an amount,
 * and never anything that looks like an OTP or a code. Nothing leaves the
 * phone from here: the app reads the queue when it opens.
 */
public class BcaNotificationListener extends NotificationListenerService {
    /** BCA mobile (m-BCA) and myBCA. */
    static final Set<String> PACKAGES = new HashSet<>(Arrays.asList(
        "com.bca",
        "com.bca.mybca.omni.android"
    ));

    private static final Pattern AMOUNT = Pattern.compile("(?i)(rp\\.?|idr)\\s*\\d");
    private static final Pattern SECRET = Pattern.compile(
        "(?i)\\b(otp|kode verifikasi|kode rahasia|verification code|one[- ]time|pin)\\b");

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        capture(sbn);
    }

    /** Catch what arrived while we were disconnected (after a reboot or update). */
    @Override
    public void onListenerConnected() {
        try {
            StatusBarNotification[] active = getActiveNotifications();
            if (active == null) return;
            for (StatusBarNotification sbn : active) capture(sbn);
        } catch (RuntimeException ignored) {
            // The shade can't always be read right after connecting; new posts still arrive.
        }
    }

    private void capture(StatusBarNotification sbn) {
        if (sbn == null || !PACKAGES.contains(sbn.getPackageName())) return;
        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        Bundle x = n.extras;
        if (x == null) return;

        String title = str(x.getCharSequence(Notification.EXTRA_TITLE));
        String text = str(x.getCharSequence(Notification.EXTRA_TEXT));
        String big = str(x.getCharSequence(Notification.EXTRA_BIG_TEXT));
        StringBuilder body = new StringBuilder(big.isEmpty() ? text : big);
        if (!big.isEmpty() && !text.isEmpty() && !big.contains(text)) body.insert(0, text + "\n");
        CharSequence[] lines = x.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        if (lines != null) {
            for (CharSequence line : lines) {
                String l = str(line);
                if (!l.isEmpty() && body.indexOf(l) < 0) body.append('\n').append(l);
            }
        }
        String all = title + "\n" + body;
        if (!AMOUNT.matcher(all).find() || SECRET.matcher(all).find()) return;

        long when = n.when > 0 ? n.when : sbn.getPostTime();
        String id = UUID.nameUUIDFromBytes(
            (sbn.getPackageName() + "|" + when + "|" + all).getBytes(StandardCharsets.UTF_8)).toString();
        try {
            JSONObject item = new JSONObject();
            item.put("id", id);
            item.put("pkg", sbn.getPackageName());
            item.put("title", title);
            item.put("text", body.toString().trim());
            item.put("postedAt", when);
            NotificationQueue.add(this, item);
        } catch (JSONException ignored) {
            // Only strings and a long: can't happen.
        }
    }

    private static String str(CharSequence cs) {
        return cs == null ? "" : cs.toString().trim();
    }
}
