# Story Draft: Asset Loans

Design basis: technical-design.md (TD-01 to TD-03).

## Epic E1: Lending

### S1-01: Lend an asset
As an asset clerk I want to record a loan so we know who has each laptop.

Acceptance criteria:
- S1-01-AC1: Given an available asset, when the clerk records a loan to a borrower with a due date, then the asset's state becomes On loan and the loan is saved.
- S1-01-AC2: Given an asset already on loan, when the clerk tries to record another loan, then the form refuses it with "Asset is already on loan".

### S1-02: Return an asset
As an asset clerk I want to record a return so the asset can be lent again.

Acceptance criteria:
- S1-02-AC1: Given an asset on loan, when the clerk records its return, then the asset's state becomes Available and the loan is closed.
