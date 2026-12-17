import {
    ALLOWED,
    AtomicRule,
    CrudLitteral,
    FORBIDDEN,
    leavesToExpression,
    LINTER_CODES,
    Permission
} from "./garules-common";
import {NAME_BY_PERMISSION_CODE, PERMISSION_CODE_BY_NAME, RowsFactory} from "./grist-atomic-rules";

type Filters = {
    user: ColumnFilter<string>,
    action: ColumnFilter<CrudLitteral>,
    table: ColumnFilter<string>,
    column: ColumnFilter<string>,
    expression: ColumnFilter<string>,
    status: ColumnFilter<boolean>,
    memo: ColumnFilter<string>,
    linter: ColumnFilter<string>,
}

type ColName = "user"
    | "action"
    | "table"
    | "column"
    | "expression"
    | "status"
    | "memo"
    | "linter"

type BaseColumnFilter<T> = {
    values: T[];
    chosen: Set<T>;
    locked: Set<T>;
}

type ColumnFilter<T> = BaseColumnFilter<T> & {
    toString: (value: T) => string;
    fromString: (s: string) => T;
}


export class GARHTMLPageHandler {
    private doc: HTMLDocument;
    private table: HTMLTableElement;
    private tableBody: HTMLTableSectionElement;
    atomicRules: AtomicRule[];
    private filters: Partial<Filters>;

    constructor(doc: HTMLDocument, atomicRules: AtomicRule[]) {
        this.doc = doc;
        this.table = doc.getElementById("atomic-rules-table") as HTMLTableElement;
        this.tableBody = doc.querySelector('tbody') as HTMLTableSectionElement;
        this.atomicRules = atomicRules;
        this.filters = {};
    }

    showSummary() {
        const summaryParagraph = document.getElementById('rules-count') as HTMLParagraphElement;
        const count = this.atomicRules.length;

        let text;
        switch (count) {
            case 0:
                text = "No atomic rule found.";
                break;
            case 1:
                text = "One atomic rule found.";
                break;
            default:
                text = `${count} atomic rules found.`;
        }
        summaryParagraph.textContent = text;
        // TODO: add notice, warning and severe
    }

    addRulesToTable() {
        const template = this.doc.getElementById('acl-row-tpl') as HTMLTemplateElement;

        const children: HTMLTableRowElement[] = [];
        this.atomicRules.forEach((rule: AtomicRule, index: number) => {
            const clone = template.content.cloneNode(true) as HTMLTableRowElement;

            const parentCell = clone.querySelector(`[data-field="parent"]`) as HTMLTableCellElement;
            const button = parentCell.querySelector("button") as HTMLButtonElement;
            button.ariaLabel = "Parent of the current rule";
            button.dataset.row = String(index);

            const usersCell = clone.querySelector(`[data-field="user"]`) as HTMLTableCellElement;
            usersCell.textContent = leavesToExpression(rule.users);

            const actionsCell = clone.querySelector(`[data-field="action"]`) as HTMLTableCellElement;
            actionsCell.textContent = NAME_BY_PERMISSION_CODE[rule.permission.code];

            const tableCell = clone.querySelector(`[data-field="table"]`) as HTMLTableCellElement;
            tableCell.textContent = rule.resource.tableId;

            const columnCell = clone.querySelector(`[data-field="column"]`) as HTMLTableCellElement;
            columnCell.textContent = rule.resource.colId;

            const expressionCell = clone.querySelector(`[data-field="expression"]`) as HTMLTableCellElement;
            expressionCell.textContent = leavesToExpression(rule.recs);

            const statusCell = clone.querySelector(`[data-field="status"]`) as HTMLTableCellElement;
            statusCell.textContent = rule.permission.value ? ALLOWED : FORBIDDEN;

            const memoCell = clone.querySelector(`[data-field="memo"]`) as HTMLTableCellElement;
            memoCell.textContent = rule.memo;

            const linterCell = clone.querySelector(`[data-field="linter"]`) as HTMLTableCellElement;
            rule.sortedLinterCodes.forEach((code, index) => {
                const span = document.createElement('span');
                span.className = 'hover-item';
                span.textContent = code;
                span.dataset.tip = LINTER_CODES[code];
                linterCell.appendChild(span);
                if (index < rule.linterCodes.size - 1) {
                    linterCell.appendChild(document.createTextNode(' '));
                }
            });

            children.push(clone);
        });
        this.tableBody.replaceChildren(...children);
    }

    addFilters() {
        this.table.querySelectorAll("thead th[data-filter]").forEach((th) => {
            this.addFilter(th as HTMLTableCellElement);
        });
        this.applyFilters();
    }

    addFilter(th: HTMLTableCellElement) {
        // called once
        switch (th.dataset.filter as ColName) {
            case "user":
                this.addUserFilter(th);
                break;
            case "action":
                this.addActionFilter(th);
                break;
            case "table":
                this.addTableFilter(th);
                break;
            case "column":
                this.addColumnFilter(th);
                break;
            case "expression":
                this.addExpressionFilter(th);
                break;
            case "status":
                this.addStatusFilter(th);
                break;
            case "memo":
                this.addMemoFilter(th);
                break;
            case "linter":
                this.addLinterFilter(th);
                break;
            default:
                break;
        }
    }

    addUserFilter(th: HTMLTableCellElement) {
        const func = (atomicRule: AtomicRule) => atomicRule.users.map((leaf) => leaf.value);
        const locked = new Set<string>(["*"]);
        const baseFilter = this.#buildAnyFilter(func, locked, "*");
        const anyFilter = {
            ...baseFilter,
            toString: (v: string) => v,
            fromString: (v: string) => v
        };
        this.filters.user = anyFilter;
        this.addElements(th, anyFilter);
    }

    addActionFilter(th: HTMLTableCellElement) {
        const func = (atomicRule: AtomicRule) => atomicRule.permission.code;
        const locked = new Set<CrudLitteral>();
        const baseFilter = this.#buildStdFilter(func, locked);
        const stdFilter = {
            ...baseFilter,
            toString: (v: CrudLitteral) => NAME_BY_PERMISSION_CODE[v],
            fromString: (v: string) => PERMISSION_CODE_BY_NAME[v]
        };
        this.filters.action = stdFilter;
        this.addElements(th, stdFilter);
    }

    addTableFilter(th: HTMLTableCellElement) {
        const func = (atomicRule: AtomicRule) => atomicRule.resource.tableId;
        const locked = new Set<string>(["*"]);
        const baseFilter = this.#buildStdFilter(func, locked);
        const stdFilter = {
            ...baseFilter,
            toString: (v: string) => v,
            fromString: (v: string) => v
        };
        this.filters.table = stdFilter;
        this.addElements(th, stdFilter);
    }

    addColumnFilter(th: HTMLTableCellElement) {
        const func = (atomicRule: AtomicRule) => atomicRule.resource.colId;
        const locked = new Set<string>(["*"]);
        const baseFilter = this.#buildStdFilter(func, locked);
        const stdFilter = {
            ...baseFilter,
            toString: (v: string) => v,
            fromString: (v: string) => v
        };
        this.filters.column = stdFilter;
        this.addElements(th, stdFilter);
    }

    addExpressionFilter(th: HTMLTableCellElement) {
        const func = (atomicRule: AtomicRule) => atomicRule.recs.map((leaf) => leaf.value);
        const locked = new Set<string>(["*"]);
        const baseFilter = this.#buildAnyFilter(func, locked, "*");
        const anyFilter = {
            ...baseFilter,
            toString: (v: string) => v,
            fromString: (v: string) => v
        };
        this.filters.expression = anyFilter;
        this.addElements(th, anyFilter);
    }

    addStatusFilter(th: HTMLTableCellElement) {
        const func = (atomicRule: AtomicRule) => atomicRule.permission.value;
        const locked = new Set<boolean>();
        const baseFilter = this.#buildStdFilter(func, locked);
        const stdFilter = {
            ...baseFilter,
            toString: (v: boolean) => v ? ALLOWED : FORBIDDEN,
            fromString: (v: string) => v === ALLOWED,
        };
        this.filters.status = stdFilter;
        this.addElements(th, stdFilter);
    }

    addMemoFilter(th: HTMLTableCellElement) {
        const func = (atomicRule: AtomicRule) => atomicRule.memo;
        const locked = new Set<string>();
        const baseFilter = this.#buildStdFilter(func, locked);
        const stdFilter = {
            ...baseFilter,
            toString: (v: string) => v,
            fromString: (v: string) => v
        };
        this.filters.memo = stdFilter;
        this.addElements(th, stdFilter);
    }

    addLinterFilter(th: HTMLTableCellElement) {
        const func = (atomicRule: AtomicRule) => atomicRule.sortedLinterCodes;
        const locked = new Set<string>();
        const baseFilter = this.#buildAnyFilter(func, locked, "");
        const anyFilter = {
            ...baseFilter,
            toString: (v: string) => v,
            fromString: (v: string) => v
        };
        this.filters.linter = anyFilter;
        this.addElements(th, anyFilter);
    }

    #buildAnyFilter<T>(func: (atomicRule: AtomicRule) => T[], locked: Set<T>, empty?: T): BaseColumnFilter<T> {
        const valuesSet = new Set<T>();
        if (empty !== undefined) {
            valuesSet.add(empty);
        }
        this.atomicRules.forEach((atomicRule) => {
            func(atomicRule).forEach((v) => {
                valuesSet.add(v)
            });
        });
        const values = [...valuesSet].sort();
        return {
            values: values,
            chosen: valuesSet,
            locked: locked,
        };
    }

    #buildStdFilter<T>(func: (atomicRule: AtomicRule) => T, locked: Set<T>) {
        const valuesSet = new Set<T>();
        this.atomicRules.forEach((atomicRule) => {
            valuesSet.add(func(atomicRule));
        });
        const values = [...valuesSet].sort();
        const stdFilter: BaseColumnFilter<T> = {
            values: values,
            chosen: valuesSet,
            locked: locked,
        };
        return stdFilter;
    }

    addElements<T>(th: HTMLTableCellElement, columnFilter: ColumnFilter<T>) {
        const filterClone = this.doc.getElementById("column-filter-tpl") as HTMLTemplateElement;
        const itemClone = this.doc.getElementById("column-filter-item-tpl") as HTMLTemplateElement;

        const fragment = filterClone.content.cloneNode(true) as DocumentFragment;
        const wrap = fragment.querySelector(".col-head") as HTMLDivElement;
        const titleSpan = wrap.querySelector(".col-title") as HTMLSpanElement;
        const details = wrap.querySelector("details.filter") as HTMLDetailsElement;
        const summary = details.querySelector("summary") as HTMLElement;
        const menu = details.querySelector(".menu") as HTMLDivElement;
        const allBtn = details.querySelector('[data-action="all"]') as HTMLButtonElement;
        const clearBtn = details.querySelector('[data-action="clear"]') as HTMLButtonElement;

        // Move header text into the title span and replace th content
        titleSpan.textContent = th.textContent?.trim() ?? "";
        th.replaceChildren(wrap);

        /** Sync the badge */
        const syncBadge = () => {
            const count = columnFilter.chosen.size;
            const total = columnFilter.values.length;
            switch (count) {
                case 0:
                    summary.textContent = "Nothing";
                    break;
                case total:
                    summary.textContent = "All";
                    break;
                default:
                    summary.textContent = `${count}/${total}`;
            }
            details.dataset.active = String(count);
        };

        /** Add checkboxes from item template */
        const checkboxes = columnFilter.values.map((val) => {
            const isLocked = columnFilter.locked.has(val);
            const valStr = columnFilter.toString(val);

            const itemFragment = itemClone.content.cloneNode(true) as DocumentFragment;
            const label = itemFragment.querySelector("label") as HTMLLabelElement;
            const input = label.querySelector("input") as HTMLInputElement;
            const textSpan = label.querySelector(".item-text") as HTMLSpanElement;

            input.value = valStr;
            input.disabled = isLocked;
            textSpan.textContent = valStr;

            input.addEventListener("change", () => {
                if (isLocked) {
                    input.checked = true;
                    return;
                }
                input.checked ? columnFilter.chosen.add(val) : columnFilter.chosen.delete(val);
                syncBadge();
                this.applyFilters();
            });

            menu.append(label);
            return input;
        });

        /** Button events */
        allBtn.addEventListener("click", () => {
            columnFilter.chosen.clear();
            for (const cb of checkboxes) {
                cb.checked = true;
                columnFilter.chosen.add(columnFilter.fromString(cb.value));
            }
            syncBadge();
            this.applyFilters();
        });

        clearBtn.addEventListener("click", () => {
            columnFilter.chosen.clear();
            for (const cb of checkboxes) {
                const value = columnFilter.fromString(cb.value);
                const keep = columnFilter.locked.has(value);
                cb.checked = keep;
                if (keep) {
                    columnFilter.chosen.add(value);
                }
            }
            syncBadge();
            this.applyFilters();
        });

        syncBadge();
    }

    applyFilters() {
        const htmlRows = [...this.table.tBodies[0].rows];
        const rulesMatcher = new RulesMatcher(this.filters);
        this.atomicRules.forEach((rule, index) => {
            const htmlRow = htmlRows[index];
            const visible = rulesMatcher.match(rule);
            htmlRow.hidden = !visible;
        });
    }

    addParentRules() {
        const infoWindow = this.doc.getElementById('center-info-window') as HTMLDialogElement;
        const windowBody = this.doc.getElementById('info-window-body') as HTMLDivElement;
        const closeBtn = this.doc.getElementById('close-window-btn') as HTMLButtonElement;

        const infoTemplate = this.doc.getElementById("row-detail-tpl") as HTMLTemplateElement;

        this.tableBody.addEventListener('click', (event: MouseEvent) => {
            // closest parent of class info trigger
            const trigger = (event.target as HTMLElement).closest('.info-trigger') as HTMLButtonElement;
            if (!trigger) {
                return;
            }

            const index = parseInt(trigger.dataset.row!);
            const parentRule = this.atomicRules[index].parentRule;
            const infoClone = infoTemplate.content.cloneNode(true) as HTMLDivElement;
            const spans = infoClone.querySelectorAll<HTMLSpanElement>("span");
            spans[0].textContent = parentRule.resource.tableId;
            spans[0].className = "parent-info";
            spans[1].textContent = parentRule.resource.colIds.join(", ");
            spans[1].className = "parent-info";
            spans[2].textContent = parentRule.aclFormula;
            spans[2].className = "parent-info";

            const valueByCode = new Map<string, boolean>();
            parentRule.permissions.forEach(p => {
                valueByCode.set(p.code, p.value);
            });

            for (const ch of ["R", "C", "U", "D", "S"]) {
                const pSpan = infoClone.querySelector(`#p${ch}`)!;
                const value = valueByCode.get(ch);
                switch (value) {
                    case undefined:
                        pSpan.className = "neutral parent-info";
                        pSpan.textContent = "  ";
                        pSpan.ariaLabel = `no decision: ${ch}`;
                        break;
                    case true:
                        pSpan.className = "positive parent-info";
                        pSpan.textContent = `+${ch}`;
                        pSpan.ariaLabel = `positive: ${ch}`;
                        break;
                    case false:
                        pSpan.className = "negative parent-info";
                        pSpan.textContent = `-${ch}`;
                        pSpan.ariaLabel = `negative: ${ch}`;
                        break;
                }
            }

            spans[8].textContent = parentRule.memo;

            windowBody.innerHTML = '';
            windowBody.appendChild(infoClone);
            infoWindow.showModal();
        });

        // Close when clicking anywhere outside the window
        // Because info window covers the whole window, the modal itself is a child.
        infoWindow.addEventListener('click', (event: MouseEvent) => {
            if (event.target === infoWindow) {
                infoWindow.close();
            }
        });

        // Close on '✕' button
        closeBtn.addEventListener('click', () => infoWindow.close());
    }
}

class RulesMatcher {
    filters: Partial<Filters>;

    constructor(filters: Partial<Filters>) {
        this.filters = filters;
    }

    match(rule: AtomicRule): boolean {
        const userFilter = this.filters.user;
        if (userFilter !== undefined) {
            let users = rule.users.map((u) => u.value);
            if (users.length === 0) {
                if (!userFilter.chosen.has("*")) {
                    return false;
                }
            } else if (!users.some((u) => userFilter.chosen.has(u))) {
                return false;
            }
        }
        const actionFilter = this.filters.action;
        if (actionFilter !== undefined) {
            let m = actionFilter.chosen.has(rule.permission.code);
            if (!m) {
                return false;
            }
        }
        const tableFilter = this.filters.table;
        if (tableFilter !== undefined) {
            let m = tableFilter.chosen.has(rule.resource.tableId);
            if (!m) {
                return false;
            }
        }
        const columnFilter = this.filters.column;
        if (columnFilter !== undefined) {
            let m = columnFilter.chosen.has(rule.resource.colId);
            if (!m) {
                return false;
            }
        }
        const expressionFilter = this.filters.expression;
        if (expressionFilter !== undefined) {
            let recs = rule.recs.map((u) => u.value);
            if (recs.length === 0) {
                if (!expressionFilter.chosen.has("*")) {
                    return false;
                }
            } else if (!recs.some((r) => expressionFilter.chosen.has(r))) {
                return false;
            }
        }
        const statusFilter = this.filters.status;
        if (statusFilter !== undefined) {
            let m = statusFilter.chosen.has(rule.permission.value);
            if (!m) {
                return false;
            }
        }
        const memoFilter = this.filters.memo;
        if (memoFilter !== undefined) {
            let m = memoFilter.chosen.has(rule.memo);
            if (!m) {
                return false;
            }
        }
        const linterFilter = this.filters.linter;
        if (linterFilter !== undefined) {
            if (rule.linterCodes.size === 0) {
                if (!linterFilter.chosen.has("")) {
                    return false;
                }
            } else {
                if (!rule.sortedLinterCodes.some((u) => linterFilter.chosen.has(u))) {
                    return false;
                }
            }
        }

        return true;
    }
}