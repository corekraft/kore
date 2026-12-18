package dev.kore.flagger.flags

object AudienceRules {
    const val SUBJECT_REF_BYTES = 32

    fun requireRow(kind: String, groupName: String?, subjectRef: ByteArray) {
        require(kind == "user" || kind == "group") {
            "The audience kind \"$kind\" is not known. Use \"user\" or \"group\"."
        }
        require(kind != "group" || groupName != null) {
            "A group audience row has no group name. Name the group, for example \"beta\"."
        }
        require(kind != "user" || groupName == null) {
            "A user audience row has the group name \"$groupName\". Remove the group name, or use the kind \"group\"."
        }
        require(subjectRef.size == SUBJECT_REF_BYTES) {
            "The subject hash has ${subjectRef.size} bytes. Use a subject hash of $SUBJECT_REF_BYTES bytes, as Subjects.ref gives."
        }
    }
}
