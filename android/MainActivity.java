package app.daybreak.budget;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;

public final class MainActivity extends Activity {
 private WebView view;
 private String pendingToken;
 private boolean pageReady;

 private final class NativeBridge {
  @JavascriptInterface public void openExternalAuth(String url) {
   if (url == null || !url.startsWith("https://")) return;
   runOnUiThread(() -> {
    try {
     startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
    } catch (Exception ignored) {}
   });
  }
 }

 private void handleAuthIntent(Intent intent) {
  if (intent == null) return;
  Uri data = intent.getData();
  if (data == null || !"hishab".equals(data.getScheme()) || !"auth-callback".equals(data.getHost())) return;
  String token = data.getQueryParameter("token");
  if (token == null || !token.matches("^[a-f0-9]{64}$")) return;
  if (pageReady && view != null) {
   deliverToken(token);
  } else {
   pendingToken = token;
  }
 }

 private void deliverToken(String token) {
  view.post(() -> view.evaluateJavascript(
   "window.dispatchEvent(new CustomEvent('hishab-auth',{detail:'" + token + "'}))",
   null
  ));
 }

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
  view.addJavascriptInterface(new NativeBridge(), "HishabNative");
  view.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
    Uri u = r.getUrl();
    if (u != null && "https".equals(u.getScheme()) && !"appassets.androidplatform.net".equals(u.getHost())) {
     try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
    }
    return true;
   }
   @Override public void onPageFinished(WebView w, String url) {
    pageReady = true;
    if (pendingToken != null) {
     String t = pendingToken;
     pendingToken = null;
     deliverToken(t);
    }
   }
   @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
    Uri u=r.getUrl();
    String file=u.getPath();
    if(!"appassets.androidplatform.net".equals(u.getHost())||file==null||file.contains(".."))return null;
    String type=file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":file.endsWith(".svg")?"image/svg+xml":file.endsWith(".woff2")?"font/woff2":file.endsWith(".png")?"image/png":"text/html";
    try{return new WebResourceResponse(type,null,getAssets().open(file.substring(1)));}
    catch(IOException ex){return null;}
   }
  });
  handleAuthIntent(getIntent());
  view.loadUrl("https://appassets.androidplatform.net/index.html");
 }

 @Override protected void onNewIntent(Intent intent) {
  super.onNewIntent(intent);
  setIntent(intent);
  handleAuthIntent(intent);
 }

 @Override public void onBackPressed(){
  view.evaluateJavascript("document.querySelector('dialog[open]')? (window.dispatchEvent(new Event('daybreak-back')),true):false",v->{if(!"true".equals(v))finish();});
 }
}
