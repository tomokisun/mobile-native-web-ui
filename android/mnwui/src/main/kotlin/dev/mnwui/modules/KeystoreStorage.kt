package dev.mnwui.modules

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.contract.StorageKeyParams
import dev.mnwui.contract.StorageModule
import dev.mnwui.contract.StorageSetParams
import dev.mnwui.contract.StorageValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Small secrets, encrypted with an AES key that never leaves the Keystore. */
internal class KeystoreStorage(private val context: Context) : StorageModule {
    private val preferences by lazy { context.getSharedPreferences("dev.mnwui.storage", Context.MODE_PRIVATE) }

    private val key: SecretKey by lazy {
        val store = KeyStore.getInstance(PROVIDER).apply { load(null) }
        store.getKey(ALIAS, null) as SecretKey? ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER).run {
            init(
                KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build(),
            )
            generateKey()
        }
    }

    override suspend fun get(params: StorageKeyParams, screen: ScreenHandle): StorageValue = withContext(Dispatchers.IO) {
        val stored = preferences.getString(params.key, null) ?: return@withContext StorageValue()
        try {
            StorageValue(decrypt(params.key, Base64.decode(stored, Base64.NO_WRAP)))
        } catch (_: GeneralSecurityException) {
            // The key is gone, for example after a restore on another device.
            preferences.edit().remove(params.key).apply()
            StorageValue()
        }
    }

    override suspend fun set(params: StorageSetParams, screen: ScreenHandle) = withContext(Dispatchers.IO) {
        val encrypted = try {
            encrypt(params.key, params.value)
        } catch (error: GeneralSecurityException) {
            throw BridgeException("storage_failed", error.message ?: error.toString())
        }
        preferences.edit().putString(params.key, Base64.encodeToString(encrypted, Base64.NO_WRAP)).apply()
    }

    override suspend fun remove(params: StorageKeyParams, screen: ScreenHandle) = preferences.edit().remove(params.key).apply()

    // The name is authenticated, so values cannot be swapped between keys.
    private fun encrypt(name: String, value: String): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION).apply {
            init(Cipher.ENCRYPT_MODE, key)
            updateAAD(name.toByteArray())
        }
        return cipher.iv + cipher.doFinal(value.toByteArray())
    }

    private fun decrypt(name: String, data: ByteArray): String {
        val cipher = Cipher.getInstance(TRANSFORMATION).apply {
            init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, data, 0, IV_BYTES))
            updateAAD(name.toByteArray())
        }
        return String(cipher.doFinal(data, IV_BYTES, data.size - IV_BYTES))
    }

    private companion object {
        const val PROVIDER = "AndroidKeyStore"
        const val ALIAS = "dev.mnwui.storage"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
        const val TAG_BITS = 128
    }
}
