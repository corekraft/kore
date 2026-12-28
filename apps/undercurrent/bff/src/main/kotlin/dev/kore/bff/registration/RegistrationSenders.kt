package dev.kore.bff.registration

internal const val EVERY_PRODUCT = "*"

private const val PRODUCT_SEPARATOR = "|"
private const val ENTRY_SEPARATOR = ","
private const val SUBJECT_SEPARATOR = "="

class RegistrationSender(
    val subject: String,
    private val products: Set<String>,
) {
    fun writes(product: String): Boolean = EVERY_PRODUCT in products || product in products
}

data class RegistrationSenders(
    val writes: Map<String, Set<String>>,
    val malformed: List<String>,
) {
    val subjects: Set<String>
        get() = writes.keys

    fun senderOf(subject: String): RegistrationSender? =
        writes[subject]?.let { RegistrationSender(subject, it) }

    companion object {
        fun parse(setting: String): RegistrationSenders {
            val entries =
                setting.split(ENTRY_SEPARATOR).map(String::trim).filter(String::isNotEmpty)
            val (malformed, valid) = entries.partition { isMalformed(it) }
            val writes = mutableMapOf<String, MutableSet<String>>()
            valid.forEach { entry ->
                val subject = subjectOf(entry)
                writes.getOrPut(subject) { mutableSetOf() }.addAll(productsOf(entry))
            }
            return RegistrationSenders(writes, malformed)
        }

        private fun subjectOf(entry: String): String =
            entry.substringBefore(SUBJECT_SEPARATOR).trim()

        private fun productsOf(entry: String): List<String> =
            if (SUBJECT_SEPARATOR in entry) {
                entry.substringAfter(SUBJECT_SEPARATOR).split(PRODUCT_SEPARATOR).map(String::trim)
            } else {
                listOf(entry)
            }

        private fun isMalformed(entry: String): Boolean =
            SUBJECT_SEPARATOR in entry &&
                (subjectOf(entry).isEmpty() || productsOf(entry).any(String::isEmpty))
    }
}
