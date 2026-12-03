package com.bitechez.field;

import android.os.Bundle;
import com.bitechez.field.widgets.FieldWidgetsPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Home-screen widgets: data from the app, and taps that open a screen.
        registerPlugin(FieldWidgetsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
