package dev.kore.grants.audit

fun auditValue(value: String): String {
    val written = StringBuilder(value.length)
    for (char in value) {
        if (Character.isISOControl(char) || char == '\u2028' || char == '\u2029') {
            written.append("\\u").append(char.code.toString(16).padStart(4, '0'))
        } else {
            written.append(char)
        }
    }
    return written.toString()
}
