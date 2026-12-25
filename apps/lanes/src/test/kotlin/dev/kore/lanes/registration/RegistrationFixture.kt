package dev.kore.lanes.registration

object RegistrationFixture {
    private const val RESOURCE = "/registration/lane-subject.json"

    fun text(): String =
        checkNotNull(RegistrationFixture::class.java.getResource(RESOURCE)) {
            "No fixture at $RESOURCE on the test classpath. Put the file at apps/lanes/src/test/resources/registration/lane-subject.json."
        }.readText()
}
