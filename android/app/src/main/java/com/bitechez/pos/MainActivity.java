package com.bitechez.pos;

import android.os.Bundle;

import com.bitechez.pos.printer.BzPrinterPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // BiteChez's own printer plugin lives in the app, so it is registered here rather than through npm.
        registerPlugin(BzPrinterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
