export const exampleRdapResponse = JSON.stringify({
  objectClassName: "domain",
  ldhName: "example.com",
  events: [
    { eventAction: "registration", eventDate: "1995-08-14T04:00:00Z" },
    { eventAction: "expiration", eventDate: "2027-08-13T04:00:00Z" },
    { eventAction: "last changed", eventDate: "2025-08-14T07:01:38Z" },
  ],
});

export const responseWithoutExpiration = JSON.stringify({
  objectClassName: "domain",
  ldhName: "example.com",
  events: [{ eventAction: "registration", eventDate: "1995-08-14T04:00:00Z" }],
});

export const responseWithoutEvents = JSON.stringify({
  objectClassName: "domain",
  ldhName: "example.com",
});

export const responseWithBadExpiration = JSON.stringify({
  objectClassName: "domain",
  ldhName: "example.com",
  events: [{ eventAction: "expiration", eventDate: "13 August 2027" }],
});

export const responseWithNumericExpiration = JSON.stringify({
  objectClassName: "domain",
  ldhName: "example.com",
  events: [{ eventAction: "expiration", eventDate: 20270813 }],
});

export const responseWithTwoExpirations = JSON.stringify({
  objectClassName: "domain",
  ldhName: "example.com",
  events: [
    { eventAction: "expiration", eventDate: "2027-08-13T04:00:00Z" },
    { eventAction: "expiration", eventDate: "2028-08-13T04:00:00Z" },
  ],
});

export const notJson = "<html><body>Not Found</body></html>";

export const notAnObject = "[]";
