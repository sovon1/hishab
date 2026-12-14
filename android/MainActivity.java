package app.daybreak.budget;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import android.net.Uri;

public final class MainActivity extends Activity {
 private WebView view;
 @Override public void onCreate(Bundle state) {
  super.onCreate(state);
  view = new WebView(this);
  FrameLayout frame = new FrameLayout(this);
  frame.setBackgroundColor(0xff0b3934);
  frame.addView(view);
  frame.setOnApplyWindowInsetsListener((v,insets)->{
   v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
   return insets.consumeSystemWindowInsets();
  });
  setContentView(frame);
  frame.requestApplyInsets();
  WebSettings settings = view.getSettings();
  settings.setJavaScriptEnabled(true);
  settings.setDomStorageEnabled(true);
  settings.setAllowFileAccess(false);
  settings.setAllowContentAccess(false);
  view.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
   @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
    Uri u=r.getUrl();
    String file=u.getPath();
    if(!"appassets.androidplatform.net".equals(u.getHost())||file==null||file.contains(".."))return null;
    String type=file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":file.endsWith(".svg")?"image/svg+xml":file.endsWith(".woff2")?"font/woff2":file.endsWith(".png")?"image/png":"text/html";
    try{return new WebResourceResponse(type,null,getAssets().open(file.substring(1)));}
    catch(IOException ex){return null;}
   }
  });
  view.loadUrl("https://appassets.androidplatform.net/index.html");
 }
 @Override public void onBackPressed(){
  view.evaluateJavascript("document.querySelector('dialog[open]')? (window.dispatchEvent(new Event('daybreak-back')),true):false",v->{if(!"true".equals(v))finish();});
 }
}
