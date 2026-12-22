package com.brknue.news;

import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // the page is black, so the strips behind the status and navigation bars are too
        int black = 0xFF030303;
        getWindow().setBackgroundDrawable(new ColorDrawable(black));
        getWindow().setStatusBarColor(black);
        getWindow().setNavigationBarColor(black);
        // Back returns to the tab before; with nothing to go back to, or offline, it leaves the app
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView page = getBridge().getWebView();
                boolean offline = String.valueOf(page.getUrl()).startsWith(getBridge().getErrorUrl());
                if (page.canGoBack() && !offline) page.goBack();
                else moveTaskToBack(true);
            }
        });
    }
}
