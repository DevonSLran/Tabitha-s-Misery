package com.devonsamuel.luminousprecision;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * BCA notifications waiting for the app to read them. The listener runs while
 * the WebView is closed, so it only stores; the app parses and imports the
 * next time it opens, then removes what it handled.
 *
 * "seen" remembers ids already queued so a notification still sitting in the
 * shade isn't queued again after it was imported or dismissed (the listener
 * re-reads the shade whenever it reconnects).
 */
final class NotificationQueue {
    private static final String PREFS = "bca_notification_queue";
    private static final String ITEMS = "items";
    private static final String SEEN = "seen";
    private static final int MAX_ITEMS = 300;
    private static final int MAX_SEEN = 1000;

    private NotificationQueue() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray read(SharedPreferences p, String key) {
        try {
            return new JSONArray(p.getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** Oldest entries go first when a list is over its cap. */
    private static JSONArray tail(JSONArray a, int max) {
        if (a.length() <= max) return a;
        JSONArray out = new JSONArray();
        for (int i = a.length() - max; i < a.length(); i++) out.put(a.opt(i));
        return out;
    }

    /** Adds the item unless its id was queued before. Returns true if added. */
    static synchronized boolean add(Context ctx, JSONObject item) {
        SharedPreferences p = prefs(ctx);
        String id = item.optString("id");
        JSONArray seen = read(p, SEEN);
        for (int i = 0; i < seen.length(); i++) {
            if (id.equals(seen.optString(i))) return false;
        }
        seen.put(id);
        JSONArray items = read(p, ITEMS);
        items.put(item);
        p.edit()
            .putString(ITEMS, tail(items, MAX_ITEMS).toString())
            .putString(SEEN, tail(seen, MAX_SEEN).toString())
            .apply();
        return true;
    }

    static synchronized JSONArray list(Context ctx) {
        return read(prefs(ctx), ITEMS);
    }

    static synchronized int size(Context ctx) {
        return read(prefs(ctx), ITEMS).length();
    }

    /** Removes the given ids. They stay in "seen", so they won't come back. */
    static synchronized int remove(Context ctx, Set<String> ids) {
        SharedPreferences p = prefs(ctx);
        JSONArray items = read(p, ITEMS);
        JSONArray keep = new JSONArray();
        int removed = 0;
        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it != null && ids.contains(it.optString("id"))) removed++;
            else if (it != null) keep.put(it);
        }
        p.edit().putString(ITEMS, keep.toString()).apply();
        return removed;
    }
}
