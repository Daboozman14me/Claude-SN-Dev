# Technical Design: Asset Loans

- **TD-01** Table x_1_loan_record with fields asset (reference), borrower (reference to sys_user), due_date (date), returned_on (date).
- **TD-02** A before-insert business rule on x_1_loan_record aborts the insert when the asset already has an open loan.
- **TD-03** Only users with the x_1_loan.clerk role can create or update loan records; everyone else has read access only. Enforced by ACLs on x_1_loan_record (create, write).
