# Field casing

Users can type either uppercase or lowercase. Forms convert the following fields automatically, and backend schemas normalize them before validation and storage:

| Field | Stored and displayed format |
| --- | --- |
| Username | lowercase |
| Role | lowercase |
| Vehicle registration number | UPPERCASE |
| Brand, including maintenance part brands | UPPERCASE |
| Document type code and label | UPPERCASE |

Names, model names, document numbers, passwords, and other free text retain their casing. Existing required fields, length limits, uniqueness rules, role permissions, and password checks still apply.

Migration `018_field_casing.sql` normalizes existing records and adds database triggers for future writes. It refuses to run if two usernames would become identical after normalization. Take a verified backup before applying the migration. Historical audit data and saved assignment identities remain intact; the client displays their registration and brand fields using the same casing rules.

Document filters and detail links accept mixed-case document type codes and resolve them to uppercase. Vehicle type names remain independent of document types.
