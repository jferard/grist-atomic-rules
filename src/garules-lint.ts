import {
    ACLRule,
    assertNever,
    AtomicRule,
    CrudLitteral,
    getOrDefault,
    JSONPrimitive,
    Leaf,
    Lint,
    LintResult, Permission,
    RawNode
} from "./garules-common";
import {Extractor} from "./grist-atomic-rules";

function createLintResult(lint: Lint, vars?: object): LintResult {
    return new LintResult(lint, vars);
}

// TODO: add isFormula
// TODO: add isTriggerFormula
export type ColType =
    { type: "Text" }
    | { type: "Numeric" }
    | { type: "Choice", values: any[] }
    | { type: "Date" }
    | { type: "Int" }
    | { type: "Any" }
    | { type: "Bool" }
    | { type: "DateTime", timeZone: string }
    | { type: "Ref", tableId: string }
    | { type: "RefList", tableId: string }
    | { type: "List" }
    | { type: "Null" } // in case of null value

export const TEXT_TYPE: ColType = {type: "Text"};
export const NUMERIC_TYPE: ColType = {type: "Numeric"};
export const ANY_TYPE: ColType = {type: "Any"};
export const BOOL_TYPE: ColType = {type: "Bool"};
export const LIST_TYPE: ColType = {type: "List"};
export const NULL_TYPE: ColType = {type: "Null"};

type LintACLRule = (rule: ACLRule, colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) => void;
type LintACLRuleGroup = (rules: ACLRule[], colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) => void;
type LintAtomicRule = (rule: AtomicRule, colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) => void;
type LintAtomicRuleGroup = (rules: AtomicRule[], colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) => void;

/**
 * 1. severe access
 * 2. severe type
 * 5. warning ACL
 * 6. warning Python
 * 8. info un-necessary
 * 9. info */

/** 1. QUALITY **/
export const lintWarningCreateUseNewRec: Lint = {
    code: "GAR510",
    level: "warning",
    messageTemplate: "C: use 'newRec', not 'rec'",
};

export const lintWarningConstTrueFalse: Lint = {
    code: "GAR610",
    level: "warning",
    messageTemplate: "Use of const booleans: {{booleans}}",
};

export const lintInfoMissingMemo: Lint = {
    code: "GAR910",
    level: "info",
    messageTemplate: "Missing memo",
};

export const lintInfoExtraIgnore: Lint = {
    code: "GAR911",
    level: "info",
    messageTemplate: "'!GARXXX' in memo does not match any warning",
};

/** 2. USELESS RULES **/
export const lintWarningReadDeleteNoNewRec: Lint = {
    code: "GAR520",
    level: "warning",
    messageTemplate: "Read/Delete: name 'newRec' is not defined",
};

export const lintWarningUpdateCantRead: Lint = {
    code: "GAR522",
    level: "warning",
    messageTemplate: "Update/Delete, but can't Read",
};

export const lintInfoMoreGenericCol: Lint = {
    code: "GAR820",
    level: "info",
    messageTemplate: "Unnecessary rule: a more generic rule exists (col *)"
};

export const lintInfoMoreGenericTable: Lint = {
    code: "GAR821",
    level: "info",
    messageTemplate: "Unnecessary rule: a more generic rule exists (table *)"
};

export const lintInfoDuplicate: Lint = {
    code: "GAR823",
    level: "info",
    messageTemplate: "Unnecessary rule: an identical rule exists"
};

export const lintInfoOpposite: Lint = {
    code: "GAR824",
    level: "info",
    messageTemplate: "Unnecessary rule: an opposite rule exists"
};

/** 3. TYPES **/
export const lintSevereDate: Lint = {
    code: "GAR230",
    level: "severe",
    messageTemplate: `Don't use date type in ACL`,
};

export const lintSevereEqIncompatibleTypes: Lint = {
    code: "GAR231",
    level: "severe",
    messageTemplate: `Can't check equality between {{type1}} and {{type2}}`,
};

export const lintSevereLtIncompatibleTypes: Lint = {
    code: "GAR232",
    level: "severe",
    messageTemplate: `Can't check order between {{type1}} and {{type2}}`,
};

export const lintSevereConditionIsBoolean: Lint = {
    code: "GAR233",
    level: "severe",
    messageTemplate: `A condition should be a boolean`,
};

export const lintSevereArithError: Lint = {
    code: "GAR234",
    level: "severe",
    messageTemplate: `Arithmetic operation between non numeric types`,
};

export const lintSevereListElementError: Lint = {
    code: "GAR235",
    level: "severe",
    messageTemplate: `List elements of different types`,
};

export const lintWarningIncompatibleRefs: Lint = {
    code: "GAR530",
    level: "warning",
    messageTemplate: `Comparison of incompatible refs: {{tableId1}} vs {{tableId2}}`,
};

export const lintWarningAny: Lint = {
    code: "GAR531",
    level: "warning",
    messageTemplate: `Avoid any type: {{value}}`,
};

export const lintWarningNotExpectsBoolean: Lint = {
    code: "GAR532",
    level: "warning",
    messageTemplate: `Use not only for booleans`,
};

export const lintWarningIsNone: Lint = {
    code: "GAR630",
    level: "warning",
    messageTemplate: `Use "is"/"is not" for None comparison`,
};

export const lintWarningDontIs: Lint = {
    code: "GAR631",
    level: "warning",
    messageTemplate: `Don't use "is"/"is not" if it's not for None comparison`,
};

export const lintWarningLogicError: Lint = {
    code: "GAR632",
    level: "warning",
    messageTemplate: `And/or for booleans`,
};

/** 4. ACCESS **/
export const lintSevereWildcardPermission: Lint = {
    code: "GAR140",
    level: "severe",
    messageTemplate: "Permission allowed to *"
};

export const lintSevereUpdateRecNewRec: Lint = {
    code: "GAR141",
    level: "severe",
    messageTemplate: "Update: checks 'newRec' but not 'rec'",
};

export const lintSevereStructure: Lint = {
    code: "GAR142",
    level: "severe",
    messageTemplate: "Structure: non OWNER can update structure",
};

export const lintSevereFormula: Lint = {
    code: "GAR143",
    level: "severe",
    messageTemplate: "Formula: non OWNER can update formula",
};

export const lintSevereRecreate: Lint = {
    code: "GAR144",
    level: "severe",
    messageTemplate: "User can't Update rec, but can Delete/Create",
};

export const lintSevereGiveSelfUpdate: Lint = {
    code: "GAR145",
    level: "severe",
    messageTemplate: "User can give himself the right to Read/Create/Update/Delete",
};

export const lintSevereAttrUserName: Lint = {
    code: "GAR146",
    level: "severe",
    messageTemplate: "Don't use user.Name, use user.Email"
};

export const lintSevereUserAttribute: Lint = {
    code: "GAR147",
    level: "severe",
    messageTemplate: "User attribute ou userAttribute does not exist",
};

export const lintWarningUdpateUserAttribute: Lint = {
    // can be more specific
    code: "GAR540",
    level: "warning",
    messageTemplate: "Non OWNER can Create/Update/Delete userAttributes table",
};

export const lintWarningReadUserAttribute: Lint = {
    // can be more specific
    code: "GAR541",
    level: "warning",
    messageTemplate: "Non OWNER can Read userAttributes table",
};

/** 5. MISC **/
export const lintInfoConstEmail: Lint = {
    code: "GAR950",
    level: "info",
    messageTemplate: "Some email consts found in users condition: {{emails}}"
};

export const lintWarningCreateRead: Lint = {
    code: "GAR550",
    level: "warning",
    messageTemplate: "User can create but not read"
};

export const lintInfoCognitiveComplexity: Lint = {
    // https://www.sonarsource.com/docs/CognitiveComplexity.pdf
    code: "GAR951",
    level: "info",
    messageTemplate: "Complex rule"
};

export const lintInfoTableComplexity: Lint = {
    code: "GAR952",
    level: "info",
    messageTemplate: "Number of conditions on a table"
};


/** Lints **/
function missingMemoLint(rule: ACLRule) {
    if (rule.memo === "") {
        rule.lintResults.add(createLintResult(lintInfoMissingMemo));
    }
}

function wildcardPermissionLint(rule: AtomicRule) {
    const users = rule.users;
    if (users.length === 0 && rule.permission.value) {
        rule.lintResults.add(createLintResult(lintSevereWildcardPermission));
    }
}

function recNewRecLint(rule: AtomicRule) {
    switch (rule.permission.code) {
        case "C":
            if (rule.recs.some((r) => r.objDeps.has("rec"))) {
                rule.lintResults.add(createLintResult(lintWarningCreateUseNewRec));
            }
            break;
        case "R":
            if (rule.recs.some((r) => r.objDeps.has("newRec"))) {
                rule.lintResults.add(createLintResult(lintWarningReadDeleteNoNewRec));
            }
            break;
        case "U":
            if (rule.recs.some((r) => r.objDeps.has("newRec")) && !rule.recs.some((r) => r.objDeps.has("rec"))) {
                rule.lintResults.add(createLintResult(lintSevereUpdateRecNewRec));
            }
            break;
        case "D":
            if (rule.recs.some((r) => r.objDeps.has("newRec"))) {
                rule.lintResults.add(createLintResult(lintWarningReadDeleteNoNewRec));
            }
            break;
    }
}


type PState = {
    cause: AtomicRule;
    value: boolean | null;
}


class CRUDState {
    R: PState | null;
    C: PState | null;
    U: PState | null;
    D: PState | null;
    S: PState | null;

    constructor() {
        this.R = null;
        this.C = null;
        this.U = null;
        this.D = null;
        this.S = null;
    }

    update(rule: AtomicRule) {
        const p = rule.permission;
        this[p.code] = { cause: rule, value: p.value};
    }

    unset(rule: AtomicRule) {
        const p = rule.permission;
        this[p.code] = null;
    }

    isnull(): boolean {
        return this.R === null && this.C === null && this.U === null && this.D === null && this.S === null;
    }
}

class UnnecessaryRuleLinter {
    crudStateByRecByUsersByColIdByTableId: Map<string, Map<string, Map<string, Map<string, CRUDState>>>>;

    constructor() {
        this.crudStateByRecByUsersByColIdByTableId = new Map<string, Map<string, Map<string, Map<string, CRUDState>>>>();
    }

    get(rule: AtomicRule): CRUDState | undefined {
        return this.crudStateByRecByUsersByColIdByTableId.get(rule.tableId)?.get(rule.colId)?.get(rule.usersValue)?.get(rule.recsValue);
    }

    update(rule: AtomicRule): CRUDState {
        let storedState = this.createEmpty(rule);
        storedState.update(rule);
        return storedState;
    }

    createEmpty(rule: AtomicRule): CRUDState {
        let crudStateByRecByUsersByColId = this.crudStateByRecByUsersByColIdByTableId.get(rule.tableId);
        if (crudStateByRecByUsersByColId === undefined) {
            crudStateByRecByUsersByColId = new Map();
            this.crudStateByRecByUsersByColIdByTableId.set(rule.tableId, crudStateByRecByUsersByColId);
        }

        let crudStateByRecByUsers = crudStateByRecByUsersByColId.get(rule.colId);
        if (crudStateByRecByUsers === undefined) {
            crudStateByRecByUsers = new Map();
            crudStateByRecByUsersByColId.set(rule.colId, crudStateByRecByUsers);
        }

        let crudStateByRec = crudStateByRecByUsers.get(rule.usersValue);
        if (crudStateByRec === undefined) {
            crudStateByRec = new Map();
            crudStateByRecByUsers.set(rule.usersValue, crudStateByRec);
        }

        let storedState = crudStateByRec.get(rule.recsValue);
        if (storedState === undefined) {
            storedState = new CRUDState();
            crudStateByRec.set(rule.recsValue, storedState);
        }
        return storedState;
    }

    cleanUpRules(rule: AtomicRule) {
        // remove all rules that this rule supersedes
        const crudStateByRecByUsersByColId = this.crudStateByRecByUsersByColIdByTableId.get(rule.tableId);
        if (crudStateByRecByUsersByColId === undefined) {
            return;
        }
        const crudStateByRecsByUsers = crudStateByRecByUsersByColId.get(rule.colId);
        if (crudStateByRecsByUsers === undefined) {
            return;
        }
        for (const [users, crudStateByRecs] of crudStateByRecsByUsers.entries()) {
            const differentUsers = users !== rule.usersValue;
            for (const [recs, crudState] of crudStateByRecs.entries()) {
                if (differentUsers || recs !== rule.recsValue) {
                    const curP = rule.permission;
                    crudState[curP.code] = null;
                    if (crudState.isnull()) {
                        crudStateByRecs.delete(recs);
                    }
                }
            }
        }
    }

    get tablesIds(): string[] {
        return [...this.crudStateByRecByUsersByColIdByTableId.keys()];
    }

    nonWildcardTableStates(rule: AtomicRule) {
        const states: CRUDState[] = [];
        for (const [tableId, crudStateByRecByUsersByColId] of this.crudStateByRecByUsersByColIdByTableId.entries()) {
            if (tableId === "*") {
                continue;
            }
            let crudStateByRecByUsers = crudStateByRecByUsersByColId.get(rule.colId);
            if (crudStateByRecByUsers === undefined) {
                continue;
            }
            let crudStateByRec = crudStateByRecByUsers.get(rule.usersValue);
            if (crudStateByRec === undefined) {
                continue;
            }
            let crudState = crudStateByRec.get(rule.recsValue);
            if (crudState === undefined) {
                continue;
            }
            states.push(crudState);
        }
        return states;
    }

    nonWildcardColStates(rule: AtomicRule) {
        const states: CRUDState[] = [];
        const crudStateByRecByUsersByColId = this.crudStateByRecByUsersByColIdByTableId.get(rule.tableId);
        if (crudStateByRecByUsersByColId === undefined) {
            return states;
        }

        for (const [colId, crudStateByRecByUsers] of crudStateByRecByUsersByColId.entries()) {
            if (colId === "*") {
                continue;
            }
            let crudStateByRec = crudStateByRecByUsers.get(rule.usersValue);
            if (crudStateByRec === undefined) {
                continue;
            }
            let crudState = crudStateByRec.get(rule.recsValue);
            if (crudState === undefined) {
                continue;
            }
            states.push(crudState);
        }
        return states;
    }
}

export function rulesConsistencyLintGroup(rules: AtomicRule[]) {
    if (rules.length === 0) {
        return;
    }

    const [firstRule, ...otherRules] = rules;

    let linter = new UnnecessaryRuleLinter();
    linter.update(firstRule);

    let prevRule = firstRule;

    for (const curRule of otherRules) {
        const curP = curRule.permission;

        let storedState = linter.get(curRule);
        if (storedState === undefined) {
            storedState = linter.createEmpty(curRule);
        }

        if (curRule.tableId === "*" && prevRule.tableId !== "*") { // new table
            // we just reached wildcard table, let's check all rules before
            for (const otherState of linter.nonWildcardTableStates(curRule)) {
                const otherPState = otherState[curP.code];
                if (otherPState !== null && otherPState.value === curP.value) {
                    otherPState.cause.lintResults.add(new LintResult(lintInfoMoreGenericTable));
                }
            }
        } else if (curRule.colId === "*" && prevRule.colId !== "*") { // new col
            // we just reached wildcard col, let's check all rules before
            for (const otherState of linter.nonWildcardColStates(curRule)) {
                const otherPState = otherState[curP.code];
                if (otherPState !== null && otherPState.value === curP.value) {
                    otherPState.cause.lintResults.add(new LintResult(lintInfoMoreGenericCol));
                }
            }
        } else {
            const storedPState = storedState[curP.code];
            if (storedPState !== null) {
                if (storedPState.value === curP.value) {
                    curRule.lintResults.add(new LintResult(lintInfoDuplicate));
                } else if (storedPState.value === !curP.value) {
                    curRule.lintResults.add(new LintResult(lintInfoOpposite));
                }
            }
        }

        linter.cleanUpRules(curRule);
        const newState = linter.update(curRule); // add the current permission and forget other permissions

        if (newState.R?.value === false) {
            if (newState.C?.value === true) {
                curRule.lintResults.add(new LintResult(lintWarningCreateRead));
            }
            if (newState.U?.value === true || newState.D?.value === true) {
                curRule.lintResults.add(new LintResult(lintWarningUpdateCantRead));
            }
        }

        prevRule = curRule;
    }
}

function unnecessaryRuleLintGroup2(rules: AtomicRule[]) {
    if (rules.length === 0) {
        return;
    }

    // split into buckets
    const atomicRulesByColIdByTableIdByCRUD = new Map<CrudLitteral, Map<string, Map<string, AtomicRule[]>>>();
    rules.forEach(rule => {
        let atomicRulesByColIdByTableId: Map<string, Map<string, AtomicRule[]>> = getOrDefault(atomicRulesByColIdByTableIdByCRUD, rule.permission.code, (_) => new Map());
        if (rule.resource.tableId === "*") {
            let _atomicRulesByColId: Map<string, AtomicRule[]> = getOrDefault(atomicRulesByColIdByTableId, "*", (_) => new Map());
            for (let atomicRulesByColId of atomicRulesByColIdByTableId.values()) {
                let _atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, "*", (_) => []);
                for (let atomicRules of atomicRulesByColId.values()) {
                    atomicRules.push(rule);
                }
            }
        } else {
            let atomicRulesByColId: Map<string, AtomicRule[]> = getOrDefault(atomicRulesByColIdByTableId, rule.resource.tableId, (_) => new Map());
            if (rule.resource.colId === "*") {
                let _atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, rule.resource.colId, (_) => []);
                for (let atomicRules of atomicRulesByColId.values()) {
                    atomicRules.push(rule);
                }
            } else {
                let atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, rule.resource.colId, (_) => []);
                atomicRules.push(rule);
            }
        }
    });

    const buckets = new Array<AtomicRule[]>();
    for (const atomicRulesByColIdByTableId of atomicRulesByColIdByTableIdByCRUD.values()) {
        for (const atomicRulesByColId of atomicRulesByColIdByTableId.values()) {
            for (const atomicRules of atomicRulesByColId.values()) {
                buckets.push(atomicRules);
            }
        }
    }

    let i = 0;
    for (const bucket of buckets) {
        i = i + 1;
        for (const [curIndex, curRule] of bucket.entries()) {
            // always look below
            for (const otherRule of bucket.slice(curIndex + 1)) {
                let sameResource = otherRule.resource.tableId === curRule.resource.tableId && otherRule.resource.colId === curRule.resource.colId;
                let sameUsers = otherRule.hasSameUsers(curRule);
                let sameRecs = otherRule.hasSameRecs(curRule);

                if (otherRule.permission.value === curRule.permission.value) {
                    if (sameUsers && sameRecs) {
                        if (sameResource) {
                            // this is basically the same rule!
                            otherRule.lintResults.add(createLintResult(lintInfoDuplicate));
                            // same permission: this does not stop the investigation.
                        } else {
                            // different resource: look to what has changed
                            // is it more generic?
                            if (otherRule.resource.colId === "*" && curRule.resource.colId !== "*") {
                                // more generic column
                                curRule.lintResults.add(createLintResult(lintInfoMoreGenericCol));
                                // we found what we were looking for
                                break;
                            }
                            if (otherRule.resource.tableId === "*" && curRule.resource.tableId !== "*") {
                                // more generic table
                                curRule.lintResults.add(createLintResult(lintInfoMoreGenericTable));
                                // we found what we were looking for
                                break;
                            }
                            // same permission, different resource: this does not stop the investigation.
                        }
                    } else if (otherRule.users.length === 0 && sameRecs) {
                        // noting new
                    } else {
                        // same permission: this does not stop the investigation.
                    }
                } else {
                    if (sameResource) {
                        if (sameUsers && sameRecs) {
                            // this is basically the same rule with an opposite permission!
                            otherRule.lintResults.add(createLintResult(lintInfoOpposite));
                            break;
                        } else {
                            // we're talking about the same table/column
                            // we don't know if users/recs are the same (we can't check it)
                            // be serious, just break
                            break;
                        }
                    } else {
                        // we're talking about a different table/column
                        // just continue the journey
                    }
                }
            }
        }
    }
}

function shouldReadLint(rules: AtomicRule[]) {
    if (rules.length === 0) {
        return;
    }

    // split into buckets
    const atomicRulesByColIdByTableId = new Map<string, Map<string, AtomicRule[]>>();
    rules.forEach(rule => {
        if (rule.resource.tableId === "*") {
            let _atomicRulesByColId: Map<string, AtomicRule[]> = getOrDefault(atomicRulesByColIdByTableId, "*", (_) => new Map());
            for (let atomicRulesByColId of atomicRulesByColIdByTableId.values()) {
                let _atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, "*", (_) => []);
                for (let atomicRules of atomicRulesByColId.values()) {
                    atomicRules.push(rule);
                }
            }
        } else {
            let atomicRulesByColId: Map<string, AtomicRule[]> = getOrDefault(atomicRulesByColIdByTableId, rule.resource.tableId, (_) => new Map());
            if (rule.resource.colId === "*") {
                let _atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, rule.resource.colId, (_) => []);
                for (let atomicRules of atomicRulesByColId.values()) {
                    atomicRules.push(rule);
                }
            } else {
                let atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, rule.resource.colId, (_) => []);
                atomicRules.push(rule);
            }
        }
    });

    const buckets = new Array<AtomicRule[]>();
    for (const atomicRulesByColId of atomicRulesByColIdByTableId.values()) {
        for (const atomicRules of atomicRulesByColId.values()) {
            buckets.push(atomicRules);
        }
    }

    let i = 0;
    for (const bucket of buckets) {
        i = i + 1;
        for (const [curIndex, curRule] of bucket.entries()) {
            // always look below
            for (const otherRule of bucket.slice(curIndex + 1)) {
                // if we find a U or D then /R
                // if we find a C then /R
            }
        }
    }
}

// https://html.spec.whatwg.org/multipage/input.html#e-mail-state
const emailRegex = /[a-zA-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*./g;

function constEmailLint(rule: AtomicRule) {
    const emailsFound = new Set();
    const extractor = new Extractor();

    rule.users.forEach((user) => {
        const consts = extractor.extractConsts(user.node);

        const strings = [...consts].filter((c) => typeof (c) === "string");
        const emailsArrays = strings.map(s => s.match(emailRegex)).filter(ms => ms !== null);
        emailsArrays.forEach(a => {
            a.forEach(e => {
                emailsFound.add(e)
            })
        });
    });


    if (emailsFound.size !== 0) {
        rule.lintResults.add(new LintResult(lintInfoConstEmail, {emails: [...emailsFound].join(", ")}));
    }
}

function attrUserNameLint(rule: AtomicRule) {
    const extractor = new Extractor();

    let nameFound = false;
    rule.users.forEach((user) => {
        const userAttrs = extractor.extractUserAttrs(user.node);
        for (let userAttr of userAttrs) {
            if (userAttr.length === 1 && userAttr[0] === "Name") {
                nameFound = true;
            }
        }
    });

    if (nameFound) {
        rule.lintResults.add(new LintResult(lintSevereAttrUserName));
    }
}


function constTrueFalseLint(rule: AtomicRule) {
    const booleansFound = new Set();

    function callback(leaf: Leaf) {
        const extractor = new Extractor();
        const consts = extractor.extractConsts(leaf.node);

        const booleans = [...consts].filter((c) => typeof (c) === "boolean");
        booleans.forEach(b => {
            booleansFound.add(b);
        });
    }

    rule.users.forEach(callback);
    rule.recs.forEach(callback);

    if (booleansFound.size !== 0) {
        rule.lintResults.add(new LintResult(lintWarningConstTrueFalse, {booleans: [...booleansFound].join(", ")}));
    }
}

class TypesChecker {
    extractor: Extractor;
    rule: AtomicRule;
    colTypeByColIdByTableId: Map<string, Map<string, ColType>>;
    userAttrs: UserAttrs | null;

    static create(rule: AtomicRule, colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) {
        const extractor = new Extractor();
        return new TypesChecker(extractor, rule, colTypeByColIdByTableId, userAttrs);

    }

    constructor(extractor: Extractor, rule: AtomicRule, colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) {
        this.extractor = extractor;
        this.rule = rule;
        this.colTypeByColIdByTableId = colTypeByColIdByTableId;
        this.userAttrs = userAttrs;
    }

    lint() {
        for (const rec of this.rule.recs) {
            const node = rec.node as RawNode;
            if (this.getType(node).type !== "Bool") {
                this.rule.lintResults.add(new LintResult(lintSevereConditionIsBoolean));
            }
        }
    }

    private getType(rawNode: RawNode): ColType {
        switch (rawNode.nodeType.code) {
            case "Is":
            case "IsNot":
                this.isCheck(rawNode);
                return BOOL_TYPE;
            case "Eq":
            case "NotEq":
                this.eqCheck(rawNode);
                return BOOL_TYPE;
            case "Gt":
            case "GtE":
            case "Lt":
            case "LtE":
                this.ltCheck(rawNode);
                return BOOL_TYPE;
            case "Not":
                this.notCheck(rawNode);
                return BOOL_TYPE;
                break;
            case "Const":
                return this.getConstType(rawNode);
            case "Name":
                return this.getNameType(rawNode);
            case "Attr":
                return this.getAttrType(rawNode, this.rule.resource.tableId);
            case "Comment":
                return NULL_TYPE;
            case "Add":
            case "Sub":
            case "Mult":
            case "Mod":
            case "Div":
                this.arithCheck(rawNode);
                return NUMERIC_TYPE;
            case "In":
            case "NotIn":
                this.inCheck(rawNode);
                return BOOL_TYPE;
                break;
            case "And":
            case "Or":
                this.andCheck(rawNode);
                return BOOL_TYPE;
                break;
            case "List":
                this.listCheck(rawNode);
                return LIST_TYPE;
            default:
                assertNever(rawNode.nodeType.code);
        }
    }

    private isCheck(node: RawNode) {
        const child2 = node.children[1] as RawNode;
        const type2 = this.getType(child2);
        if (type2.type !== "Null") {
            this.rule.lintResults.add(new LintResult(lintWarningDontIs));
        }
    }

    private eqCheck(node: RawNode) {
        const child1 = node.children[0] as RawNode;
        const child2 = node.children[1] as RawNode;
        const type1 = this.getType(child1);
        const type2 = this.getType(child2);

        if (type1.type === "Any") {
            this.rule.lintResults.add(new LintResult(lintWarningAny, {value: child1}));
            return;
        }
        if (type2.type === "Any") {
            this.rule.lintResults.add(new LintResult(lintWarningAny, {value: child2}));
            return;
        }
        if (type1.type === "Null" || type2.type === "Null") {
            this.rule.lintResults.add(new LintResult(lintWarningIsNone));
            return;
        }
        if (type1.type === "Date" || type2.type === "Date" || type1.type === "DateTime" || type2.type === "DateTime") {
            this.rule.lintResults.add(new LintResult(lintSevereDate));
            return;
        }
        if (type1.type === "Ref" && type2.type === "Ref") {
            if (type1.tableId !== type2.tableId) {
                this.rule.lintResults.add(new LintResult(lintWarningIncompatibleRefs, {
                    tableId1: type1.tableId,
                    tableId2: type2.tableId
                }));
            }
            return;
        }
        if (type1.type === "RefList" && type2.type === "RefList") {
            if (type1.tableId !== type2.tableId) {
                this.rule.lintResults.add(new LintResult(lintWarningIncompatibleRefs, {
                    tableId1: type1.tableId,
                    tableId2: type2.tableId
                }));
            }
            return;
        }

        switch (type1.type) {
            case "Text":
                if (type2.type === "Choice") {
                    // if child1.isConst()
                } else if (type2.type !== "Text") {
                    this.rule.lintResults.add(new LintResult(lintSevereEqIncompatibleTypes, {
                        type1: type1.type,
                        type2: type2.type
                    }));
                }
                break;
            case "Int":
            case "Numeric":
                switch (type2.type) {
                    case "Numeric":
                    case "Int":
                        break;
                    default:
                        this.rule.lintResults.add(new LintResult(lintSevereEqIncompatibleTypes, {
                            type1: type1.type,
                            type2: type2.type
                        }));
                }
                break;
            case "Choice":
                switch (type2.type) {
                    case "Text":
                    default:
                        this.rule.lintResults.add(new LintResult(lintSevereEqIncompatibleTypes, {
                            type1: type1.type,
                            type2: type2.type
                        }));
                }
                break;
            case "Bool":
                if (type2.type != "Bool") {
                    this.rule.lintResults.add(new LintResult(lintSevereEqIncompatibleTypes, {
                        type1: type1.type,
                        type2: type2.type
                    }));
                }
                break;
        }
    }

    private ltCheck(node: RawNode) {
        const child1 = node.children[0] as RawNode;
        const child2 = node.children[1] as RawNode;
        const type1 = this.getType(child1);
        const type2 = this.getType(child2);

        if (!(this.isNumeric(type1) && this.isNumeric(type2))) {
            this.rule.lintResults.add(new LintResult(lintSevereLtIncompatibleTypes, {
                type1: type1.type,
                type2: type2.type
            }));
        }
    }

    private isNumeric(type1: { type: "Text" } | { type: "Numeric" } | { type: "Choice"; values: any[] } | {
        type: "Date"
    } | { type: "Int" } | { type: "Any" } | { type: "Bool" } | { type: "DateTime"; timeZone: string } | {
        type: "Ref";
        tableId: string
    } | { type: "RefList"; tableId: string } | { type: "List" } | { type: "Null" }) {
        return type1.type === "Numeric" || type1.type === "Int";
    }

    private notCheck(node: RawNode) {
        const child = node.children[0] as RawNode;
        const type = this.getType(child);
        if (type.type !== "Bool" && type.type !== "Null") {
            this.rule.lintResults.add(new LintResult(lintWarningNotExpectsBoolean));
        }
    }

    private getConstType(rawNode: RawNode): ColType {
        const constChild = rawNode.children[0] as JSONPrimitive;
        switch (typeof constChild) {
            case "boolean":
                return BOOL_TYPE;
            case "number":
                return NUMERIC_TYPE;
            case "string":
                return TEXT_TYPE;
            default:
                if (constChild === null) {
                    return NULL_TYPE;
                } else {
                    console.error(`Primitive type ${constChild} (${typeof constChild})`);
                    return ANY_TYPE;
                }
        }
    }

    private getNameType(rawNode: RawNode): ColType {
        const nameChild = rawNode.children[0];
        switch (nameChild) {
            case "OWNER":
            case "EDITOR":
            case "VIEWER":
            case "GUEST":
                return TEXT_TYPE;
            default:
                console.error("Name type", nameChild);
                return ANY_TYPE;
        }
    }

    private getAttrType(rawNode: RawNode, tableId: string): ColType {
        const nameAndAttrs = this.extractor.gatherAttrs(rawNode);
        if (nameAndAttrs.length === 0) {
            console.error("Empty attr", rawNode.children);
            return ANY_TYPE;
        }
        const [name, ...attrs] = nameAndAttrs;
        switch (name) {
            case "user":
                switch (attrs[0]) {
                    case "Access":
                    case "Email":
                    case "Name":
                    case "SessionID":
                    case "LinkKey": // any value is a string
                        return TEXT_TYPE;
                    case "UserID":
                        return NUMERIC_TYPE;
                    default:
                        if (this.userAttrs !== null) {
                            if (this.userAttrs.name === attrs[0]) {
                                const tableId = this.userAttrs.tableId;
                                const colId = attrs[1];
                                if (colId === "id") {
                                    return {type: "Ref", tableId: tableId};
                                }
                                const t = this.colTypeByColIdByTableId.get(tableId)?.get(colId);
                                if (t !== undefined) {
                                    return t;
                                }
                            }
                        }
                    // return unk attribute
                }
                break;
            case "rec":
            case "newRec":
                if (tableId !== "*") {
                    const colId = attrs[0];
                    const t = this.colTypeByColIdByTableId.get(tableId)?.get(colId);
                    if (t !== undefined) {
                        return t;
                    }
                }
                break;
        }
        console.error(
            `Unknown attr ${name}.${attrs.join('.')} (table = ${tableId})`);
        return NULL_TYPE;
    }

    private arithCheck(node: RawNode) {
        const child1 = node.children[0] as RawNode;
        const child2 = node.children[1] as RawNode;
        const type1 = this.getType(child1);
        const type2 = this.getType(child2);
        if (!(this.isNumeric(type1) && this.isNumeric(type2))) {
            this.rule.lintResults.add(new LintResult(lintSevereArithError)); // TODO add parameters to message
        }
    }

    private inCheck(node: RawNode) {
        // TODO : value in list / ref in ref list / str in str / value in choice
    }

    private andCheck(node: RawNode) {
        const child1 = node.children[0] as RawNode;
        const child2 = node.children[1] as RawNode;
        const type1 = this.getType(child1);
        const type2 = this.getType(child2);
        if (!(type1.type === "Bool" && type1.type === "Bool")) {
            this.rule.lintResults.add(new LintResult(lintWarningLogicError)); // TODO add parameters to message
        }
    }

    private listCheck(node: RawNode) {
        let types = node.children.map(c => this.getType(c as RawNode).type);
        if (!(types.every(t => t === t[0]))) {
            this.rule.lintResults.add(new LintResult(lintSevereListElementError)); // TODO add parameters to message
        }
    }
}

function typesLint(rule: AtomicRule, colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) {
    const typesChecker = TypesChecker.create(rule, colTypeByColIdByTableId, userAttrs);
    typesChecker.lint();
}

export class RulesLinter {
    private colTypeByColIdByTableId: Map<string, Map<string, ColType>>;
    private userAttrs: UserAttrs | null;
    private aclLints: Array<LintACLRule>;
    private aclGroupLints: Array<LintACLRuleGroup>;
    private atomicLints: Array<LintAtomicRule>;
    private atomicGroupLints: Array<LintAtomicRuleGroup>;

    constructor(
        colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null,
        aclLinters: Array<LintACLRule>, aclGroupLints: Array<LintACLRuleGroup>,
        atomicLints: Array<LintAtomicRule>, atomicGroupLints: Array<LintAtomicRuleGroup>
    ) {
        this.colTypeByColIdByTableId = colTypeByColIdByTableId;
        this.userAttrs = userAttrs;
        this.aclLints = aclLinters;
        this.aclGroupLints = aclGroupLints;
        this.atomicLints = atomicLints;
        this.atomicGroupLints = atomicGroupLints;

    }

    lintRulesInPlace(rules: ACLRule[]) {
        for (const aclLint of this.aclLints) {
            for (const rule of rules) {
                aclLint(rule, this.colTypeByColIdByTableId, this.userAttrs);
            }
        }
        for (const aclGroupLint of this.aclGroupLints) {
            aclGroupLint(rules, this.colTypeByColIdByTableId, this.userAttrs);
        }
    }

    lintAtomicRulesInPlace(rules: AtomicRule[]) {
        for (const atomicLint of this.atomicLints) {
            for (const rule of rules) {
                atomicLint(rule, this.colTypeByColIdByTableId, this.userAttrs);
            }
        }
        for (const atomicGroupLint of this.atomicGroupLints) {
            atomicGroupLint(rules, this.colTypeByColIdByTableId, this.userAttrs);
        }
    }
}

export type UserAttrs = {
    name: string, // user.X
    tableId: string, // userAttributes table
    lookupColId: string, // col of userAttributes table
    charId: string // user.X (typically user.Email)
}

export function createRulesLinter(colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs?: UserAttrs): RulesLinter {
    return new RulesLinter(
        colTypeByColIdByTableId,
        userAttrs || null,
        [missingMemoLint],
        [],
        [wildcardPermissionLint, recNewRecLint, constEmailLint, constTrueFalseLint, attrUserNameLint, typesLint],
        [rulesConsistencyLintGroup],
    );
}
