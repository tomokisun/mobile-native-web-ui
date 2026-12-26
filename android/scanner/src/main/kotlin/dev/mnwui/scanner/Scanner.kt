package dev.mnwui.scanner

import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.NativeExtension
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.shell.Shell
import kotlinx.coroutines.CompletableDeferred

/**
 * QR codes and barcodes: `ShellConfiguration(extensions = ::scannerExtensions)`. Google Play
 * services draw the camera view, so the app needs no camera permission.
 */
fun scannerExtensions(shell: Shell): List<NativeExtension> = listOf(ShellScanner(shell))

private class ShellScanner(private val shell: Shell) : ScannerModule {
    override suspend fun scan(params: ScanCodeParams, screen: ScreenHandle): ScanCodeResult {
        val formats = params.formats.orEmpty().map(FORMATS::getValue)
        val options = GmsBarcodeScannerOptions.Builder().enableAutoZoom()
        if (formats.isNotEmpty()) options.setBarcodeFormats(formats.first(), *formats.drop(1).toIntArray())
        val result = CompletableDeferred<ScanCodeResult>()
        GmsBarcodeScanning.getClient(shell.activity, options.build()).startScan()
            .addOnSuccessListener { code ->
                val format = FORMATS.entries.firstOrNull { it.value == code.format }?.key
                result.complete(ScanCodeResult(code.rawValue?.let { ScannedCode(it, format) }))
            }
            .addOnCanceledListener { result.complete(ScanCodeResult()) }
            // Without Play services, or while they still download the scanner.
            .addOnFailureListener { result.completeExceptionally(BridgeException("unavailable", it.message ?: it.toString())) }
        return result.await()
    }

    private companion object {
        val FORMATS = mapOf(
            CodeFormat.Qr to Barcode.FORMAT_QR_CODE,
            CodeFormat.Aztec to Barcode.FORMAT_AZTEC,
            CodeFormat.DataMatrix to Barcode.FORMAT_DATA_MATRIX,
            CodeFormat.Pdf417 to Barcode.FORMAT_PDF417,
            CodeFormat.Ean13 to Barcode.FORMAT_EAN_13,
            CodeFormat.Ean8 to Barcode.FORMAT_EAN_8,
            CodeFormat.UpcE to Barcode.FORMAT_UPC_E,
            CodeFormat.Code128 to Barcode.FORMAT_CODE_128,
            CodeFormat.Code39 to Barcode.FORMAT_CODE_39,
            CodeFormat.Itf to Barcode.FORMAT_ITF,
        )
    }
}
