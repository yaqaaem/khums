package org.afaqtahavol.khumsyar.p1a.synthetic;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Protect sensitive views from Recent Apps thumbnails, screenshots, and screen recording.
        // Note: FLAG_SECURE cannot prevent external camera photography and must be verified on real devices in P1-C.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
}
