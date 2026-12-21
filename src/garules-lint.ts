import {
    ACLRule,
    AtomicRule,
    attrNodeType,
    constNodeType,
    CrudLitteral,
    eqNodeType,
    getOrDefault, gtENodeType, gtNodeType, isNodeType, isNotNodeType,
    JSONPrimitive,
    Leaf,
    Lint,
    LintResult, ltENodeType, ltNodeType,
    nameNodeType,
    notEqNodeType,
    RawNode
} from "./garules-common";
import {Extractor} from "./grist-atomic-rules";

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
    | { type: "Ref", tableId: string }
    | { type: "RefList", tableId: string }
    | { type: "Null" } // in case of null value

const TEXT_TYPE: ColType = {type: "Text"};
const NUMERIC_TYPE: ColType = {type: "Numeric"};
const ANY_TYPE: ColType = {type: "Any"};
const BOOL_TYPE: ColType = {type: "Bool"};
const NULL_TYPE: ColType = {type: "Null"};

type LintACLRule = (rule: ACLRule, colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) => void;
type LintACLRuleGroup = (rules: ACLRule[], colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) => void;
type LintAtomicRule = (rule: AtomicRule, colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) => void;
type LintAtomicRuleGroup = (rules: AtomicRule[], colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) => void;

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

/** TYPES **/
export const isIsNotForNone = {
    code: "ACL301",
    messageTemplate: `Use "is"/"is not" for None comparison`,
};

export const dontIsIsNotIfNotNone = {
    code: "ACL302",
    messageTemplate: `Don't use "is"/"is not" if it's not for None comparison`,
};

export const incompatibleRefsComparison = {
    code: "ACL303",
    messageTemplate: `Comparison of incompatible refs: {{tableId1}} vs {{tableId2}}`,
};

export const avoidAnyType = {
    code: "ACL304",
    messageTemplate: `Avoid any type: {{value}}`,
};

export const dontUseDate = {
    code: "ACL305",
    messageTemplate: `Don't use date type in ACL`,
};

export const eqIncompatibleTypes = {
    code: "ACL310",
    messageTemplate: `Can't check equality between {{type1}} and {{type2}}`,
};

export const ltIncompatibleTypes = {
    code: "ACL311",
    messageTemplate: `Can't check order between {{type1}} and {{type2}}`,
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

        const strings = [...consts].filter((c) => typeof (c) === "string");
        const emailsArrays = strings.map(s => s.match(emailRegex)).filter(ms => ms !== null);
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
        rule.lintResults.add(new LintResult(constTrueFalse, {booleans: [...booleansFound].join(", ")}));
    }
}

class TypesHelper {
    extractor: Extractor;
    colTypeByColIdByTableId: Map<string, Map<string, ColType>>;
    userAttrs: UserAttrs | null;

    constructor(extractor: Extractor, colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) {
        this.extractor = extractor;
        this.colTypeByColIdByTableId = colTypeByColIdByTableId;
        this.userAttrs = userAttrs;
    }

    getType(rawNode: RawNode, tableId: string): ColType {
        switch (rawNode.nodeType) {
            case constNodeType:
                return this.getConstType(rawNode);
            case nameNodeType:
                return this.getNameType(rawNode);
            case attrNodeType:
                return this.getAttrType(rawNode, tableId);
            default:
                // TODO : Add, Mult,...
                // TODO : Not
                // TODO : List
                console.error("TODO: Node type", rawNode);
                return ANY_TYPE;
        }
    }

    getConstType(rawNode: RawNode): ColType {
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

    getNameType(rawNode: RawNode): ColType {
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

    getAttrType(rawNode: RawNode, tableId: string): ColType {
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
        console.error("Unkonwn attr", rawNode.children, attrs);
        return NULL_TYPE;
    }
}

class TypesChecker {
    typesHelper: TypesHelper;
    rule: AtomicRule;
    colTypeByColIdByTableId: Map<string, Map<string, ColType>>;
    userAttrs: UserAttrs | null;

    static create(rule: AtomicRule, colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) {
        const extractor = new Extractor();
        const typesHelper = new TypesHelper(extractor, colTypeByColIdByTableId, userAttrs);
        return new TypesChecker(typesHelper, rule, colTypeByColIdByTableId, userAttrs);

    }

    constructor(typesHelper: TypesHelper, rule: AtomicRule, colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs: UserAttrs | null) {
        this.typesHelper = typesHelper;
        this.rule = rule;
        this.colTypeByColIdByTableId = colTypeByColIdByTableId;
        this.userAttrs = userAttrs;
    }

    lint() {
        for (const rec of this.rule.recs) {
            const node = rec.node as RawNode;
            const nodeType = node.nodeType;
            if (nodeType === isNodeType || nodeType === isNotNodeType) {
                this.isCheck(node);
            } else if (nodeType === eqNodeType || nodeType === notEqNodeType) {
                this.eqCheck(node);
            } else if (nodeType === gtNodeType || nodeType === gtENodeType || nodeType === ltNodeType || nodeType === ltENodeType) {
                this.ltCheck(node);
            }
        }
    }

    private getType(node: RawNode) {
        return this.typesHelper.getType(node, this.rule.resource.tableId);
    }

    private isCheck(node: RawNode) {
        const child2 = node.children[1] as RawNode;
        const type2 = this.getType(child2);
        if (type2.type !== NULL_TYPE.type) {
            this.rule.lintResults.add(new LintResult(dontIsIsNotIfNotNone));
        }
    }

    private eqCheck(node: RawNode) {
        const child1 = node.children[0] as RawNode;
        const child2 = node.children[1] as RawNode;
        const type1 = this.getType(child1);
        const type2 = this.getType(child2);

        if (type1.type === "Any") {
            this.rule.lintResults.add(new LintResult(avoidAnyType, {value: child1}));
            return;
        }
        if (type2.type === "Any") {
            this.rule.lintResults.add(new LintResult(avoidAnyType, {value: child2}));
            return;
        }
        if (type1.type === "Null" || type2.type === "Null") {
            this.rule.lintResults.add(new LintResult(isIsNotForNone));
            return;
        }
        if (type1.type === "Date" || type2.type === "Date" || type1.type === "DateTime" || type2.type === "DateTime") {
            this.rule.lintResults.add(new LintResult(dontUseDate));
            return;
        }
        if (type1.type === "Ref" && type2.type === "Ref") {
            if (type1.tableId !== type2.tableId) {
                this.rule.lintResults.add(new LintResult(incompatibleRefsComparison, {
                    tableId1: type1.tableId,
                    tableId2: type2.tableId
                }));
            }
            return;
        }
        if (type1.type === "RefList" && type2.type === "RefList") {
            if (type1.tableId !== type2.tableId) {
                this.rule.lintResults.add(new LintResult(incompatibleRefsComparison, {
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
                    this.rule.lintResults.add(new LintResult(eqIncompatibleTypes, {type1: type1.type, type2: type2.type}));
                }
                break;
            case "Int":
            case "Numeric":
                switch (type2.type) {
                    case "Numeric":
                    case "Int":
                        break;
                    default:
                        this.rule.lintResults.add(new LintResult(eqIncompatibleTypes, {type1: type1.type, type2: type2.type}));
                }
                break;
            case "Choice":
                switch (type2.type) {
                    case "Text":
                    default:
                        this.rule.lintResults.add(new LintResult(eqIncompatibleTypes, {type1: type1.type, type2: type2.type}));
                }
                break;
            case "Bool":
                if (type2.type != "Bool") {
                    this.rule.lintResults.add(new LintResult(eqIncompatibleTypes, {type1: type1.type, type2: type2.type}));
                }
                break;
        }
    }

    private ltCheck(node: RawNode) {
        const child1 = node.children[0] as RawNode;
        const child2 = node.children[1] as RawNode;
        const type1 = this.getType(child1);
        const type2 = this.getType(child2);

        if (type1.type !== "Numeric" && type1.type !== "Int" || type2.type !== "Numeric" && type2.type !== "Int") {
            this.rule.lintResults.add(new LintResult(ltIncompatibleTypes, {type1: type1.type, type2: type2.type}));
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
        [unnecessaryRuleLintGroup],
    );
}
