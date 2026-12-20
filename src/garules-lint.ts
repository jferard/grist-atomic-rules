import {ACLRule, AtomicRule, CrudLitteral, Leaf, Lint, LintResult} from "./garules-common";
import {Extractor, LeafTranslator} from "./grist-atomic-rules";

function createLintResult(lint: Lint, vars?: object): LintResult {
    return new LintResult(lint, vars);
}

export type ColType =
    { type: "Text" }
    | { type: "Numeric" }
    | { type: "Choice", values: any[] }
    | { type: "Date" }
    | { type: "Int" }
    | { type: "Any" }
    | { type: "Bool" }
    | { type: "DateTime", timeZone: string }
    | { type: "Ref", tableId:string }
    | { type: "RefList", tableId:string }


type LintACLRule = (rule: ACLRule, colTypeByTableIdAndColId: Map<[string, string], ColType>, userAttrs: UserAttrs | null) => void;
type LintACLRuleGroup = (rules: ACLRule[], colTypeByTableIdAndColId: Map<[string, string], ColType>, userAttrs: UserAttrs | null) => void;
type LintAtomicRule = (rule: AtomicRule, colTypeByTableIdAndColId: Map<[string, string], ColType>, userAttrs: UserAttrs | null) => void;
type LintAtomicRuleGroup = (rules: AtomicRule[], colTypeByTableIdAndColId: Map<[string, string], ColType>, userAttrs: UserAttrs | null) => void;

/** QUALITY **/
export const missingMemo = {
    code: "ACL001",
    messageTemplate: "Missing memo",
};

export const cNewRec = {
    code: "ACL101",
    messageTemplate: "C: use 'newRec', not 'rec'",
};

export const constTrueFalse = {
    code: "ACL910",
    messageTemplate: "Use of const booleans: {{booleans}}",
};

/** USELESS RULES **/
export const rdNoNewRec = {
    code: "ACL202",
    messageTemplate: "R/D: name 'newRec' is not defined",
};

export const colGeneric = {
    code: "ACL204",
    messageTemplate: "Unnecessary rule: a more generic rule exists (col *)"
};

export const tableGeneric = {
    code: "ACL205",
    messageTemplate: "Unnecessary rule: a more generic rule exists (table *)"
};

export const duplicate = {
    code: "ACL206",
    messageTemplate: "Unnecessary rule: an identical rule exists"
};

export const opposite = {
    code: "ACL207",
    messageTemplate: "Unnecessary rule: an opposite rule exists"
};

/** ACCESS **/
export const uRecAndNewRec = {
    code: "ACL203",
    messageTemplate: "U: checks 'newRec' but not 'rec'",
};

export const wildcardPermission = {
    code: "ACL201",
    messageTemplate: "Permission allowed to *"
};

/** MISC **/
export const constEmail = {
    code: "GAR001",
    messageTemplate: "Some email consts found in users condition: {{emails}}"
};

export const attrUserName = {
    code: "GAR010",
    messageTemplate: "Don't use user.Name, use user.Email"
};

/** Lints **/
function missingMemoLint(rule: ACLRule) {
    if (rule.memo === "") {
        rule.lintResults.add(createLintResult(missingMemo));
    }
}

function wildcardPermissionLint(rule: AtomicRule) {
    const users = rule.users;
    if (users.length === 0 && rule.permission.value) {
        rule.lintResults.add(createLintResult(wildcardPermission));
    }
}

function recNewRecLint(rule: AtomicRule) {
    switch (rule.permission.code) {
        case "C":
            if (rule.recs.some((r) => r.objDeps.has("rec"))) {
                rule.lintResults.add(createLintResult(cNewRec));
            }
            break;
        case "R":
            if (rule.recs.some((r) => r.objDeps.has("newRec"))) {
                rule.lintResults.add(createLintResult(rdNoNewRec));
            }
            break;
        case "U":
            if (rule.recs.some((r) => r.objDeps.has("newRec")) && !rule.recs.some((r) => r.objDeps.has("rec"))) {
                rule.lintResults.add(createLintResult(uRecAndNewRec));
            }
            break;
        case "D":
            if (rule.recs.some((r) => r.objDeps.has("newRec"))) {
                rule.lintResults.add(createLintResult(rdNoNewRec));
            }
            break;
    }
}


function unnecessaryRuleLintGroup(rules: AtomicRule[]) {
    if (rules.length === 0) {
        return;
    }

    function getOrDefault<K, V>(m: Map<K, V>, key: K, create: (k: K) => V): V {
        let value = m.get(key);
        if (value === undefined) {
            value = create(key);
            m.set(key, value);
        }
        return value;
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
                            otherRule.lintResults.add(createLintResult(duplicate));
                            // same permission: this does not stop the investigation.
                        } else {
                            // different resource: look to what has changed
                            // is it more generic?
                            if (otherRule.resource.colId === "*" && curRule.resource.colId !== "*") {
                                // more generic column
                                curRule.lintResults.add(createLintResult(colGeneric));
                                // we found what we were looking for
                                break;
                            }
                            if (otherRule.resource.tableId === "*" && curRule.resource.tableId !== "*") {
                                // more generic table
                                curRule.lintResults.add(createLintResult(tableGeneric));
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
                            otherRule.lintResults.add(createLintResult(opposite));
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

// https://html.spec.whatwg.org/multipage/input.html#e-mail-state
const emailRegex = /[a-zA-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*./g;

function constEmailLint(rule: AtomicRule) {
    const emailsFound = new Set();
    const extractor = new Extractor();

    rule.users.forEach((user) => {
        const consts = extractor.extractConsts(user.node);

        const strings = [...consts].filter((c) => typeof(c) === "string");
        const emailsArrays = strings.map(s => s.match(emailRegex)).filter(ms => ms !==null);
        emailsArrays.forEach(a => {
            a.forEach(e => {
                emailsFound.add(e)
            })
        });
    });


    if (emailsFound.size !== 0) {
        rule.lintResults.add(new LintResult(constEmail, {emails: [...emailsFound].join(", ")}));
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
        rule.lintResults.add(new LintResult(attrUserName));
    }
}


function constTrueFalseLint(rule: AtomicRule) {
    const booleansFound = new Set();

    function callback(leaf: Leaf){
        const extractor = new Extractor();
        const consts = extractor.extractConsts(leaf.node);

        const booleans = [...consts].filter((c) => typeof(c) === "boolean");
        booleans.forEach(b => {
            booleansFound.add(b);
        });
    }

    rule.users.forEach(callback);
    rule.recs.forEach(callback);

    if (booleansFound.size !== 0) {
        rule.lintResults.add(new LintResult(constTrueFalse, {booleans: [...booleansFound].join(", ")}));
    }
}

export class RulesLinter {
    private colTypeByTableIdAndColId: Map<[string, string], ColType>;
    private userAttrs: UserAttrs | null;
    private aclLints: Array<LintACLRule>;
    private aclGroupLints: Array<LintACLRuleGroup>;
    private atomicLints: Array<LintAtomicRule>;
    private atomicGroupLints: Array<LintAtomicRuleGroup>;

    constructor(
        colTypeByTableIdAndColId: Map<[string, string], ColType>, userAttrs: UserAttrs | null,
        aclLinters: Array<LintACLRule>, aclGroupLints: Array<LintACLRuleGroup>,
        atomicLints: Array<LintAtomicRule>, atomicGroupLints: Array<LintAtomicRuleGroup>
    ) {
        this.colTypeByTableIdAndColId = colTypeByTableIdAndColId;
        this.userAttrs = userAttrs;
        this.aclLints = aclLinters;
        this.aclGroupLints = aclGroupLints;
        this.atomicLints = atomicLints;
        this.atomicGroupLints = atomicGroupLints;
    }

    lintRulesInPlace(rules: ACLRule[]) {
        for (const aclLint of this.aclLints) {
            for (const rule of rules) {
                aclLint(rule, this.colTypeByTableIdAndColId, this.userAttrs);
            }
        }
        for (const aclGroupLint of this.aclGroupLints) {
            aclGroupLint(rules, this.colTypeByTableIdAndColId, this.userAttrs);
        }
    }

    lintAtomicRulesInPlace(rules: AtomicRule[]) {
        for (const atomicLint of this.atomicLints) {
            for (const rule of rules) {
                atomicLint(rule, this.colTypeByTableIdAndColId, this.userAttrs);
            }
        }
        for (const atomicGroupLint of this.atomicGroupLints) {
            atomicGroupLint(rules, this.colTypeByTableIdAndColId, this.userAttrs);
        }
    }
}

export type UserAttrs = {
    "name": string, // user.X
    "tableId": string, // userAttributes table
    "lookupColId": string, // col of userAttributes table
    "charId": string // user.X (typically user.Email)
}

export function createRulesLinter(colTypeByTableIdAndColId: Map<[string, string], ColType>, userAttrs?: UserAttrs): RulesLinter {
    return new RulesLinter(
        colTypeByTableIdAndColId,
        userAttrs || null,
        [missingMemoLint],
        [],
        [wildcardPermissionLint, recNewRecLint, constEmailLint, constTrueFalseLint, attrUserNameLint],
        [unnecessaryRuleLintGroup],
    );
}
