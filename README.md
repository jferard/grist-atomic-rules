## Grist Atomic Rules

Copyright 2026 DGFiP / DTNum / Fabrique Numérique

Licensed under the Apache License, Version 2.0.

Julien Férard <https://github.com/jferard>

> [!TIP]
> Direct link to the widget : `https://jferard.github.io/grist/grist-atomic-rules`

### Atomic rules
This widget does one simple thing: it splits the Grist access rules (ACL) into *atomic rules* return these atomic rules in 
a spreadsheet.

An atomic rule:
* concerns one right (CRUD) and only one
* has a condition that does not contain any of `or`, `in` or `not in` operators
* separates what concerns the user from what concerns the record

### Main goal
The main goal is to provide a way to check and debug Grist ACL. 

Check: by filtering the atomic rules on a user and a right, you will be able to see exactly what is allowed and what is 
forbidden.

Debug: atomic rules show weird rules. What does this condition on `newRec` have to do with the "read" right? Why do we
check have times the same rule?

### A metric and a compass
The number of atomic rules is a good metric to evaluate the complexity of ACL.

Moreover, you can use the list of atomic rules overview to reorganize and simplify the ACL of your document without
changing the logic between those access rules (who can do what on which record).





