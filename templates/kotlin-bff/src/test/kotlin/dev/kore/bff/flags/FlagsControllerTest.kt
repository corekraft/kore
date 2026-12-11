package dev.kore.bff.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`

class FlagsControllerTest {
    @Test
    fun `the flags route answers the states the reader reads from the app's own flags file`() {
        val reader = mock(FlagReader::class.java)
        `when`(reader.states()).thenReturn(
            mapOf("golden-path-example-banner" to true, "golden-path-example-other" to false),
        )

        assertEquals(
            mapOf("golden-path-example-banner" to true, "golden-path-example-other" to false),
            FlagsController(reader).flags(),
        )
    }

    @Test
    fun `the flags route answers an empty object when the reader names no flag`() {
        val reader = mock(FlagReader::class.java)
        `when`(reader.states()).thenReturn(emptyMap())

        assertEquals(emptyMap<String, Boolean>(), FlagsController(reader).flags())
    }
}
