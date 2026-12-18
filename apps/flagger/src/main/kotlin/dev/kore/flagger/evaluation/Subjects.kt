package dev.kore.flagger.evaluation

import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

@Component
class Subjects(@Value("\${flag-service.subject-key:}") key: String) {
    private val secret: ByteArray

    init {
        check(key.length >= 32) {
            "flag-service.subject-key is not set or shorter than 32 characters. Set FLAG_SERVICE_SUBJECT_KEY from the secrets store; the service keeps only a keyed hash of a subject."
        }
        secret = key.toByteArray()
    }

    fun ref(subject: String): ByteArray =
        Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(secret, "HmacSHA256")) }.doFinal(subject.toByteArray())
}
