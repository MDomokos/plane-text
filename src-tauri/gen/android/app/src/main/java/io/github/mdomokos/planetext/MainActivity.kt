package io.github.mdomokos.planetext

import android.content.ComponentName
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge

// The Android WebView ignores <a download>, has no navigator.share and no PWA
// share target. The page reaches the native versions through
// window.PlaneTextNative (app/artefact.js, app/main.js).
class MainActivity : TauriActivity() {
  private var webView: WebView? = null
  @Volatile private var shared = ""
  @Volatile private var sharedImage: Uri? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Not on a restore or a relaunch from Recents: the same intent comes back
    // and would re-open an old message.
    if (savedInstanceState == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) receive(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    receive(intent)
  }

  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    webView.addJavascriptInterface(Bridge(), "PlaneTextNative")
  }

  private fun receive(intent: Intent) {
    if (intent.action != Intent.ACTION_SEND) return
    if (intent.type?.startsWith("image/") == true) {
      @Suppress("DEPRECATION") // the typed overload is API 33+
      val uri = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM) ?: return
      // Another app chose this address. Only a content provider's, never a file path.
      if (uri.scheme != "content") return
      sharedImage = uri
    } else {
      shared = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() ?: return
    }
    // The page pulls with takeShared() / takeSharedImage(), so nothing shared
    // is ever spliced into script. On a cold start nothing listens yet and
    // main.js pulls once at startup instead.
    webView?.evaluateJavascript("window.dispatchEvent(new Event('pt-shared'))", null)
  }

  // Called on the WebView's bridge thread. share and save return "" or the error.
  inner class Bridge {
    @JavascriptInterface
    fun takeShared(): String = shared.also { shared = "" }

    // The shared photo as a data URL, or "" when there is none. A failed read
    // returns an empty data URL, which the page's image decoder rejects with
    // its usual "could not be read" message.
    // shortcut: the whole file crosses as base64, so a huge image fails that way; downscale here if that happens in practice.
    @JavascriptInterface
    fun takeSharedImage(): String {
      val uri = sharedImage ?: return ""
      sharedImage = null
      return try {
        val bytes = contentResolver.openInputStream(uri)!!.use { it.readBytes() }
        "data:${contentResolver.getType(uri) ?: "image/jpeg"};base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
      } catch (e: Throwable) { // Throwable: running out of memory is not an Exception
        "data:,"
      }
    }

    @JavascriptInterface
    fun share(text: String): String = try {
      val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
      startActivity(Intent.createChooser(send, null)
        // This app receives text/plain too; sending a message to itself is noise.
        .putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(ComponentName(this@MainActivity, MainActivity::class.java))))
      ""
    } catch (e: Exception) {
      e.toString()
    }

    @JavascriptInterface
    fun save(name: String, mime: String, base64: String): String {
      // shortcut: MediaStore Downloads needs API 29, minSdk is 24. Android 7-9
      // get this message; add ACTION_CREATE_DOCUMENT if those phones matter.
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return "Saving needs Android 10 or newer."
      if (mime != "text/plain" && mime != "text/html" && mime != "image/png") return "Unsupported file type $mime"
      var uri: Uri? = null
      return try {
        uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, name.replace('/', '_'))
          put(MediaStore.Downloads.MIME_TYPE, mime)
        })
        contentResolver.openOutputStream(uri!!)!!.use { it.write(Base64.decode(base64, Base64.DEFAULT)) }
        ""
      } catch (e: Exception) {
        uri?.let { contentResolver.delete(it, null, null) }
        e.toString()
      }
    }
  }
}
