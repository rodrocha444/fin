package app.fin.mobile;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // No emulador Android (driver GPU virtualizado ranchu/skiagl), o compositor
        // de hardware do WebView corrompe texturas de VRAM em elementos com borda/scroll.
        // Em dispositivos físicos reais, mantém aceleração de hardware normal.
        if (isEmulator() && getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        }
    }

    private static boolean isEmulator() {
        return (Build.HARDWARE != null && (Build.HARDWARE.contains("ranchu") || Build.HARDWARE.contains("goldfish")))
            || (Build.PRODUCT != null && Build.PRODUCT.contains("sdk_gphone"))
            || (Build.FINGERPRINT != null && Build.FINGERPRINT.startsWith("generic"))
            || (Build.MODEL != null && Build.MODEL.contains("Emulator"));
    }
}
