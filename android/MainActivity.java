package app.daybreak.budget;
import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;

public final class MainActivity extends Activity {
 private static final int REQ_AUDIO = 101;
 private static final int REQ_FILE = 102;
 private WebView view;
 private String pendingToken;
 private boolean pageReady;
 private PermissionRequest pendingAudioReq;
 private ValueCallback<Uri[]> pendingFileCb;
 private Uri cameraPhotoUri;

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
  settings.setMediaPlaybackRequiresUserGesture(false);
  settings.setAllowFileAccess(false);
  settings.setAllowContentAccess(true);
  view.addJavascriptInterface(new NativeBridge(), "HishabNative");
  view.setWebChromeClient(new WebChromeClient() {
   @Override public void onPermissionRequest(PermissionRequest request) {
    runOnUiThread(() -> {
     if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
      request.grant(request.getResources());
     } else {
      pendingAudioReq = request;
      requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
     }
    });
   }
   @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams params) {
    if (pendingFileCb != null) pendingFileCb.onReceiveValue(null);
    pendingFileCb = cb;
    cameraPhotoUri = null;
    Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
    pick.addCategory(Intent.CATEGORY_OPENABLE);
    pick.setType("image/*");
    Intent chooser = Intent.createChooser(pick, "Take or choose photo");
    try {
     ContentValues cv = new ContentValues();
     cv.put(MediaStore.Images.Media.DISPLAY_NAME, "hishab_" + System.currentTimeMillis() + ".jpg");
     cv.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
     Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
     if (uri != null) {
      cameraPhotoUri = uri;
      Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
      cam.putExtra(MediaStore.EXTRA_OUTPUT, uri);
      cam.setClipData(ClipData.newRawUri("", uri));
      cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
      chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{cam});
     }
    } catch (Exception ignored) {}
    try {
     startActivityForResult(chooser, REQ_FILE);
     return true;
    } catch (Exception ex) {
     pendingFileCb = null;
     cameraPhotoUri = null;
     return false;
    }
   }
  });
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

 @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
  if (code == REQ_AUDIO && pendingAudioReq != null) {
   PermissionRequest req = pendingAudioReq;
   pendingAudioReq = null;
   if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) req.grant(req.getResources());
   else req.deny();
  }
 }

 @Override protected void onActivityResult(int code, int result, Intent data) {
  if (code == REQ_FILE && pendingFileCb != null) {
   Uri[] out = null;
   if (result == RESULT_OK) {
    if (data != null && data.getData() != null) {
     out = new Uri[]{data.getData()};
     if (cameraPhotoUri != null) {
      try { getContentResolver().delete(cameraPhotoUri, null, null); } catch (Exception ignored) {}
     }
    } else if (cameraPhotoUri != null) {
     boolean hasBytes = false;
     try (InputStream is = getContentResolver().openInputStream(cameraPhotoUri)) {
      hasBytes = is != null && is.read() != -1;
     } catch (Exception ignored) {}
     if (!hasBytes && data != null && data.getExtras() != null) {
      Object thumb = data.getExtras().get("data");
      if (thumb instanceof Bitmap) {
       try (OutputStream os = getContentResolver().openOutputStream(cameraPhotoUri)) {
        if (os != null) {
         ((Bitmap) thumb).compress(Bitmap.CompressFormat.JPEG, 92, os);
         hasBytes = true;
        }
       } catch (Exception ignored) {}
      }
     }
     if (hasBytes) {
      out = new Uri[]{cameraPhotoUri};
     } else {
      try { getContentResolver().delete(cameraPhotoUri, null, null); } catch (Exception ignored) {}
     }
    }
   } else if (cameraPhotoUri != null) {
    try { getContentResolver().delete(cameraPhotoUri, null, null); } catch (Exception ignored) {}
   }
   cameraPhotoUri = null;
   pendingFileCb.onReceiveValue(out);
   pendingFileCb = null;
  }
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
