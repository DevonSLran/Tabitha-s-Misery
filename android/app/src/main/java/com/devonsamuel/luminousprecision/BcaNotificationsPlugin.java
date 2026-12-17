package com.devonsamuel.luminousprecision;

import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONException;

/** Capacitor.Plugins.BcaNotifications: the queue BcaNotificationListener fills. */
@CapacitorPlugin(name = "BcaNotifications")
public class BcaNotificationsPlugin extends Plugin {

    private boolean enabled() {
        return NotificationManagerCompat.getEnabledListenerPackages(getContext())
            .contains(getContext().getPackageName());
    }

    /** { enabled, pending } */
    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("enabled", enabled());
        r.put("pending", NotificationQueue.size(getContext()));
        call.resolve(r);
    }

    /** { items: [{ id, pkg, title, text, postedAt }] }, oldest first. */
    @PluginMethod
    public void list(PluginCall call) {
        try {
            JSObject r = new JSObject();
            r.put("items", new JSArray(NotificationQueue.list(getContext()).toString()));
            call.resolve(r);
        } catch (JSONException e) {
            call.reject("Couldn't read the notification queue", e);
        }
    }

    /** { ids: [...] } -> { removed } */
    @PluginMethod
    public void remove(PluginCall call) {
        JSArray ids = call.getArray("ids");
        Set<String> set = new HashSet<>();
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) set.add(ids.optString(i));
        }
        JSObject r = new JSObject();
        r.put("removed", NotificationQueue.remove(getContext(), set));
        call.resolve(r);
    }

    /** Android's notification access screen: straight to our switch where the OS allows it. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            intent.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                new ComponentName(getContext(), BcaNotificationListener.class).flattenToString());
        } else {
            intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (RuntimeException e) {
            getContext().startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        call.resolve();
    }

    /** App info, where Android 13+ hides "Allow restricted settings" for sideloaded apps. */
    @PluginMethod
    public void openAppInfo(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", getContext().getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }
}
