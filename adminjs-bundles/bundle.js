(function (React, designSystem, reactRouter, adminjs) {
  'use strict';

  function _interopDefault (e) { return e && e.__esModule ? e : { default: e }; }

  var React__default = /*#__PURE__*/_interopDefault(React);

  const normalizeUploadPath = filePath => {
    if (!filePath || typeof filePath !== "string") {
      return null;
    }
    const normalized = filePath.replaceAll("\\", "/");
    const uploadsIndex = normalized.indexOf("uploads/");
    if (uploadsIndex !== -1) {
      return `/${normalized.slice(uploadsIndex)}`;
    }
    return normalized.startsWith("/") ? normalized : `/${normalized}`;
  };
  const DownloadFileAttachment = props => {
    const navigate = reactRouter.useNavigate();
    const [error, setError] = React.useState(null);
    React.useEffect(() => {
      const publicPath = normalizeUploadPath(props.record?.params?.filePath);
      if (!publicPath) {
        setError("فایلی برای دانلود وجود ندارد");
        return undefined;
      }
      const fileName = props.record?.params?.originalName || props.record?.params?.fileName || pathBasename(publicPath);
      const downloadUrl = `/download-upload?path=${encodeURIComponent(publicPath.slice(1))}`;
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.setAttribute("download", fileName);
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
      const timer = window.setTimeout(() => {
        navigate(-1);
      }, 200);
      return () => {
        window.clearTimeout(timer);
      };
    }, [navigate, props.record]);
    if (error) {
      return /*#__PURE__*/React__default.default.createElement(designSystem.MessageBox, {
        variant: "danger",
        message: error
      });
    }
    return /*#__PURE__*/React__default.default.createElement(designSystem.Loader, null);
  };
  const pathBasename = filePath => {
    const parts = String(filePath).split("/");
    return parts[parts.length - 1] || "download";
  };

  const api$1 = new adminjs.ApiClient();
  const LOADING_COPY = {
    generateInsight: {
      title: "در حال دریافت تحلیل AI…",
      hint: "لطفاً صبر کنید. این درخواست ممکن است تا یک دقیقه طول بکشد."
    },
    generateIndustryInsight: {
      title: "در حال دریافت تحلیل صنعت…",
      hint: "لطفاً صبر کنید. این درخواست ممکن است تا دو دقیقه طول بکشد."
    }
  };
  const AsyncRecordActionLoader = props => {
    const {
      action,
      record,
      resource
    } = props;
    const addNotice = adminjs.useNotice();
    const navigate = reactRouter.useNavigate();
    const startedRef = React.useRef(false);
    const [error, setError] = React.useState(null);
    const copy = LOADING_COPY[action?.name] ?? {
      title: "در حال انجام عملیات…",
      hint: "لطفاً صبر کنید."
    };
    React.useEffect(() => {
      if (startedRef.current) {
        return undefined;
      }
      startedRef.current = true;
      let cancelled = false;
      const run = async () => {
        try {
          const response = await api$1.recordAction({
            resourceId: resource.id,
            recordId: record.id,
            actionName: action.name
          }, {
            method: "post"
          });
          if (cancelled) {
            return;
          }
          const {
            notice,
            redirectUrl
          } = response.data ?? {};
          if (notice) {
            addNotice(notice);
          }
          if (redirectUrl) {
            navigate(redirectUrl);
          }
        } catch (err) {
          if (cancelled) {
            return;
          }
          console.error("[AsyncRecordActionLoader]", err);
          setError("خطا در انجام درخواست. دوباره تلاش کنید.");
          addNotice({
            message: "خطا در انجام درخواست",
            type: "error"
          });
        }
      };
      run();
      return () => {
        cancelled = true;
      };
    }, [action.name, addNotice, navigate, record.id, resource.id]);
    if (error) {
      return /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        p: "xxl"
      }, /*#__PURE__*/React__default.default.createElement(designSystem.MessageBox, {
        variant: "danger",
        message: error
      }));
    }
    return /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      flex: true,
      variant: "grey",
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "column",
      p: "xxl",
      minHeight: 320
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Icon, {
      icon: "Loader",
      spin: true,
      size: 48
    }), /*#__PURE__*/React__default.default.createElement(designSystem.H3, {
      mt: "lg"
    }, copy.title), /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      mt: "default",
      opacity: 0.8
    }, copy.hint));
  };

  const normalizeScalar = raw => {
    if (raw == null || raw === "") {
      return [];
    }
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (!trimmed) {
        return [];
      }
      if (trimmed.startsWith("[")) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            return parsed.map(item => String(item).trim()).filter(Boolean);
          }
        } catch {
          return [trimmed];
        }
      }
      return [trimmed];
    }
    if (Array.isArray(raw)) {
      return raw.map(item => String(item).trim()).filter(Boolean);
    }
    if (typeof raw === "object") {
      return Object.values(raw).map(item => String(item).trim()).filter(Boolean);
    }
    return [String(raw).trim()].filter(Boolean);
  };

  /** AdminJS flat.set stores arrays as `path.0`, `path.1`, … not always `path` as array */
  const getSelectedFromRecordParams = (params, path) => {
    if (!params) {
      return [];
    }
    const direct = normalizeScalar(params[path]);
    if (direct.length) {
      return [...new Set(direct)];
    }
    const flatPrefix = `${path}.`;
    const fromFlat = Object.keys(params).filter(key => key.startsWith(flatPrefix)).sort((left, right) => {
      const leftIndex = Number(left.slice(flatPrefix.length));
      const rightIndex = Number(right.slice(flatPrefix.length));
      return leftIndex - rightIndex;
    }).map(key => String(params[key] ?? "").trim()).filter(Boolean);
    return [...new Set(fromFlat)];
  };
  const ProfileFieldKeyMultiSelect = props => {
    const {
      property,
      record,
      onChange
    } = props;
    const path = property.path || property.propertyPath || "profileFieldKeys";
    const options = property.availableValues ?? property.props?.availableValues ?? [];
    const error = record?.errors?.[path];
    const [selectedKeys, setSelectedKeys] = React.useState(() => getSelectedFromRecordParams(record?.params, path));
    const selectedSet = new Set(selectedKeys);
    const applySelection = React.useCallback(nextKeys => {
      const unique = [...new Set(nextKeys.filter(Boolean))];
      setSelectedKeys(unique);
      onChange(path, unique);
    }, [onChange, path]);
    const handleToggle = value => {
      const next = selectedSet.has(value) ? selectedKeys.filter(item => item !== value) : [...selectedKeys, value];
      applySelection(next);
    };
    return /*#__PURE__*/React__default.default.createElement(designSystem.FormGroup, {
      error: Boolean(error)
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      required: property.isRequired
    }, "Profile Field Key"), /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      mb: "default",
      size: "sm",
      color: "grey60"
    }, "\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u0686\u0646\u062F \u0641\u06CC\u0644\u062F \u067E\u0631\u0648\u0641\u0627\u06CC\u0644 \u0631\u0627 \u0647\u0645\u200C\u0632\u0645\u0627\u0646 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u06CC\u062F\u061B \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u0648\u0631\u062F \u06CC\u06A9 \u0631\u06A9\u0648\u0631\u062F \u062C\u062F\u0627 \u0630\u062E\u06CC\u0631\u0647 \u0645\u06CC\u200C\u0634\u0648\u062F."), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      maxHeight: 360,
      overflowY: "auto",
      p: "default",
      border: "default",
      borderRadius: "default"
    }, options.map(option => {
      const inputId = `${path}-${option.value}`;
      const checked = selectedSet.has(option.value);
      return /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        key: option.value,
        mb: "sm"
      }, /*#__PURE__*/React__default.default.createElement("label", {
        htmlFor: inputId,
        style: {
          cursor: "pointer",
          display: "flex",
          alignItems: "flex-start",
          gap: 8
        }
      }, /*#__PURE__*/React__default.default.createElement("input", {
        type: "checkbox",
        id: inputId,
        name: `${path}.${option.value}`,
        checked: checked,
        onChange: () => handleToggle(option.value),
        style: {
          marginTop: 4,
          flexShrink: 0
        }
      }), /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
        as: "span"
      }, option.label)));
    })), /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      mt: "sm",
      size: "sm",
      color: "grey60"
    }, selectedKeys.length, " \u0645\u0648\u0631\u062F \u0627\u0646\u062A\u062E\u0627\u0628 \u0634\u062F\u0647"), /*#__PURE__*/React__default.default.createElement(designSystem.FormMessage, null, error?.message));
  };

  const CHOICE_TYPES$1 = new Set(["RADIO", "CHECKBOX"]);
  const SCORE_OPTIONS = [{
    value: "",
    label: "—"
  }, {
    value: "1",
    label: "1"
  }, {
    value: "2",
    label: "2"
  }, {
    value: "3",
    label: "3"
  }, {
    value: "4",
    label: "4"
  }, {
    value: "5",
    label: "5"
  }];
  const emptyRow = order => ({
    label: "",
    value: "",
    score: "",
    order: order ?? 1
  });
  const parseOptionsJson = raw => {
    if (raw == null || raw === "") {
      return [];
    }
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (!trimmed) {
        return [];
      }
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    if (Array.isArray(raw)) {
      return raw;
    }
    return [];
  };
  const normalizeRows = rows => rows.map((row, index) => ({
    label: String(row?.label ?? ""),
    value: String(row?.value ?? ""),
    score: row?.score === null || row?.score === undefined || row?.score === "" ? "" : String(row.score),
    order: row?.order === null || row?.order === undefined || row?.order === "" ? index + 1 : Number(row.order) || index + 1
  }));
  const FormQuestionOptionsEditor = props => {
    const {
      property,
      record,
      onChange
    } = props;
    const path = property.path || property.propertyPath || "optionsJson";
    const error = record?.errors?.[path];
    const questionType = String(record?.params?.type ?? "");
    const isScored = record?.params?.isScored === true || record?.params?.isScored === "true" || record?.params?.isScored === "on" || record?.params?.isScored === 1;
    const weightRaw = record?.params?.weight;
    const hasWeight = weightRaw !== null && weightRaw !== undefined && String(weightRaw).trim() !== "";
    const requiresScore = isScored && hasWeight;
    const isChoiceType = CHOICE_TYPES$1.has(questionType);
    const [rows, setRows] = React.useState(() => normalizeRows(parseOptionsJson(record?.params?.[path])));
    const pushToForm = React.useCallback(nextRows => {
      const normalized = normalizeRows(nextRows);
      setRows(normalized);
      onChange(path, JSON.stringify(normalized));
    }, [onChange, path]);
    const handleFieldChange = (index, field, value) => {
      const next = rows.map((row, i) => i === index ? {
        ...row,
        [field]: value
      } : row);
      pushToForm(next);
    };
    const handleAddRow = () => {
      pushToForm([...rows, emptyRow(rows.length + 1)]);
    };
    const handleRemoveRow = index => {
      const next = rows.filter((_, i) => i !== index).map((row, i) => ({
        ...row,
        order: i + 1
      }));
      pushToForm(next);
    };
    React.useEffect(() => {
      if (!isChoiceType && rows.length > 0) {
        pushToForm([]);
      }
    }, [isChoiceType, rows.length, pushToForm]);
    const hint = React.useMemo(() => {
      if (!isChoiceType) {
        return "برای سوالات متنی یا عددی گزینه‌ای لازم نیست.";
      }
      if (requiresScore) {
        return "این سوال امتیازی است؛ برای هر گزینه نمره (۱ تا ۵) الزامی است.";
      }
      return "عنوان و مقدار هر گزینه را وارد کنید.";
    }, [isChoiceType, requiresScore]);
    if (!isChoiceType) {
      return /*#__PURE__*/React__default.default.createElement(designSystem.FormGroup, null, /*#__PURE__*/React__default.default.createElement(designSystem.Label, null, "\u06AF\u0632\u06CC\u0646\u0647\u200C\u0647\u0627\u06CC \u0633\u0648\u0627\u0644"), /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
        size: "sm",
        color: "grey60"
      }, hint));
    }
    return /*#__PURE__*/React__default.default.createElement(designSystem.FormGroup, {
      error: Boolean(error)
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, null, "\u06AF\u0632\u06CC\u0646\u0647\u200C\u0647\u0627\u06CC \u0633\u0648\u0627\u0644"), /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      mb: "default",
      size: "sm",
      color: "grey60"
    }, hint), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      border: "default",
      borderRadius: "default",
      p: "default"
    }, rows.length === 0 ? /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      size: "sm",
      color: "grey60",
      mb: "default"
    }, "\u0647\u0646\u0648\u0632 \u06AF\u0632\u06CC\u0646\u0647\u200C\u0627\u06CC \u0627\u0636\u0627\u0641\u0647 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A.") : rows.map((row, index) => /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      key: `option-row-${index}`,
      mb: "lg",
      pb: "lg",
      borderBottom: "default"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      flex: true,
      flexDirection: "row",
      flexWrap: "wrap",
      style: {
        gap: 12
      }
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      flex: "1",
      minWidth: "200px"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      size: "sm"
    }, "\u0639\u0646\u0648\u0627\u0646 \u06AF\u0632\u06CC\u0646\u0647"), /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
      value: row.label,
      onChange: e => handleFieldChange(index, "label", e.target.value)
    })), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      flex: "1",
      minWidth: "160px"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      size: "sm"
    }, "\u0645\u0642\u062F\u0627\u0631 (value)"), /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
      value: row.value,
      onChange: e => handleFieldChange(index, "value", e.target.value)
    })), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      width: "100px"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      size: "sm"
    }, "\u062A\u0631\u062A\u06CC\u0628"), /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
      type: "number",
      value: row.order,
      onChange: e => handleFieldChange(index, "order", e.target.value)
    })), requiresScore ? /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      width: "120px"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      size: "sm"
    }, "\u0646\u0645\u0631\u0647"), /*#__PURE__*/React__default.default.createElement(designSystem.Select, {
      value: SCORE_OPTIONS.find(opt => opt.value === String(row.score)) ?? SCORE_OPTIONS[0],
      options: SCORE_OPTIONS.filter(opt => opt.value !== ""),
      onChange: selected => handleFieldChange(index, "score", selected?.value ?? "")
    })) : null, /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      display: "flex",
      alignItems: "flex-end"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Button, {
      type: "button",
      size: "icon",
      variant: "text",
      color: "danger",
      onClick: () => handleRemoveRow(index),
      title: "\u062D\u0630\u0641 \u06AF\u0632\u06CC\u0646\u0647"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Icon, {
      icon: "Trash2"
    })))))), /*#__PURE__*/React__default.default.createElement(designSystem.Button, {
      type: "button",
      variant: "outlined",
      onClick: handleAddRow
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Icon, {
      icon: "Plus"
    }), "\u0627\u0641\u0632\u0648\u062F\u0646 \u06AF\u0632\u06CC\u0646\u0647")), /*#__PURE__*/React__default.default.createElement(designSystem.FormMessage, null, error?.message));
  };

  const CHOICE_TYPES = new Set(["RADIO", "CHECKBOX"]);
  const DEFAULT_TYPE_OPTIONS = [{
    value: "RADIO",
    label: "رادیویی"
  }, {
    value: "CHECKBOX",
    label: "چک‌باکس"
  }, {
    value: "TEXT",
    label: "متن"
  }];
  const emptyOption = () => ({
    label: "",
    value: ""
  });
  const emptyQuestion = order => ({
    label: "",
    type: "RADIO",
    required: true,
    order: order ?? 1,
    options: [emptyOption()]
  });
  const parseQuestionsJson = raw => {
    if (raw == null || raw === "") {
      return [];
    }
    try {
      const parsed = JSON.parse(String(raw));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
  const normalizeQuestions = questions => questions.map((question, index) => ({
    label: String(question?.label ?? ""),
    type: String(question?.type ?? "RADIO"),
    required: question?.required === false || question?.required === "false" || question?.required === "0" ? false : true,
    order: question?.order === null || question?.order === undefined || question?.order === "" ? index + 1 : Number(question.order) || index + 1,
    options: Array.isArray(question?.options) ? question.options.map(opt => ({
      label: String(opt?.label ?? ""),
      value: String(opt?.value ?? "")
    })) : []
  }));
  const FollowUpFormQuestionsEditor = props => {
    const {
      property,
      record,
      onChange
    } = props;
    const path = property.path || property.propertyPath || "questionsJson";
    const typeOptions = property.props?.typeOptions ?? DEFAULT_TYPE_OPTIONS;
    const error = record?.errors?.[path];
    const [questions, setQuestions] = React.useState(() => normalizeQuestions(parseQuestionsJson(record?.params?.[path])));
    const pushToForm = React.useCallback(nextQuestions => {
      const normalized = normalizeQuestions(nextQuestions);
      setQuestions(normalized);
      onChange(path, JSON.stringify(normalized));
    }, [onChange, path]);
    const updateQuestion = (index, patch) => {
      const next = questions.map((question, i) => i === index ? {
        ...question,
        ...patch
      } : question);
      pushToForm(next);
    };
    const handleAddQuestion = () => {
      pushToForm([...questions, emptyQuestion(questions.length + 1)]);
    };
    const handleRemoveQuestion = index => {
      const next = questions.filter((_, i) => i !== index).map((question, i) => ({
        ...question,
        order: i + 1
      }));
      pushToForm(next);
    };
    const updateOption = (questionIndex, optionIndex, field, value) => {
      const question = questions[questionIndex];
      const options = question.options.map((option, i) => i === optionIndex ? {
        ...option,
        [field]: value
      } : option);
      updateQuestion(questionIndex, {
        options
      });
    };
    const addOption = questionIndex => {
      const question = questions[questionIndex];
      updateQuestion(questionIndex, {
        options: [...question.options, emptyOption()]
      });
    };
    const removeOption = (questionIndex, optionIndex) => {
      const question = questions[questionIndex];
      const options = question.options.filter((_, i) => i !== optionIndex);
      updateQuestion(questionIndex, {
        options: options.length ? options : [emptyOption()]
      });
    };
    return /*#__PURE__*/React__default.default.createElement(designSystem.FormGroup, {
      error: Boolean(error)
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, null, "\u0633\u0648\u0627\u0644\u0627\u062A \u0641\u0631\u0645"), /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      mb: "default",
      size: "sm",
      color: "grey60"
    }, "\u0647\u0631 \u0633\u0648\u0627\u0644 \u0631\u0627 \u0628\u0627 \u0646\u0648\u0639 \u0648 \u06AF\u0632\u06CC\u0646\u0647\u200C\u0647\u0627 (\u0628\u0631\u0627\u06CC \u0631\u0627\u062F\u06CC\u0648/\u0686\u06A9\u200C\u0628\u0627\u06A9\u0633) \u062A\u0639\u0631\u06CC\u0641 \u06A9\u0646\u06CC\u062F\u061B \u0647\u0645\u0647 \u0628\u0627 \u06CC\u06A9 \u0630\u062E\u06CC\u0631\u0647 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0648\u0646\u062F."), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      border: "default",
      borderRadius: "default",
      p: "default"
    }, questions.length === 0 ? /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      size: "sm",
      color: "grey60",
      mb: "default"
    }, "\u0647\u0646\u0648\u0632 \u0633\u0648\u0627\u0644\u06CC \u0627\u0636\u0627\u0641\u0647 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A.") : questions.map((question, questionIndex) => {
      const isChoice = CHOICE_TYPES.has(question.type);
      const selectedType = typeOptions.find(opt => opt.value === question.type) ?? typeOptions[0];
      return /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        key: `follow-up-question-${questionIndex}`,
        mb: "xxl",
        pb: "xxl",
        borderBottom: "default"
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
        mb: "default",
        fontWeight: "bold"
      }, "\u0633\u0648\u0627\u0644 ", questionIndex + 1), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        flex: true,
        flexDirection: "row",
        flexWrap: "wrap",
        mb: "default",
        style: {
          gap: 12
        }
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        flex: "1",
        minWidth: "220px"
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
        size: "sm"
      }, "\u0645\u062A\u0646 \u0633\u0648\u0627\u0644"), /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
        value: question.label,
        onChange: e => updateQuestion(questionIndex, {
          label: e.target.value
        })
      })), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        width: "180px"
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
        size: "sm"
      }, "\u0646\u0648\u0639"), /*#__PURE__*/React__default.default.createElement(designSystem.Select, {
        value: selectedType,
        options: typeOptions,
        onChange: selected => {
          const type = selected?.value ?? "RADIO";
          const patch = {
            type
          };
          if (!CHOICE_TYPES.has(type)) {
            patch.options = [];
          } else if (!question.options.length) {
            patch.options = [emptyOption()];
          }
          updateQuestion(questionIndex, patch);
        }
      })), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        width: "100px"
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
        size: "sm"
      }, "\u062A\u0631\u062A\u06CC\u0628"), /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
        type: "number",
        value: question.order,
        onChange: e => updateQuestion(questionIndex, {
          order: e.target.value
        })
      })), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        display: "flex",
        alignItems: "center",
        pt: "lg"
      }, /*#__PURE__*/React__default.default.createElement(designSystem.CheckBox, {
        checked: question.required,
        onChange: () => updateQuestion(questionIndex, {
          required: !question.required
        })
      }), /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
        ml: "sm",
        size: "sm"
      }, "\u0627\u0644\u0632\u0627\u0645\u06CC"))), isChoice ? /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        ml: "default",
        pl: "default",
        borderLeft: "default"
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
        size: "sm",
        mb: "sm"
      }, "\u06AF\u0632\u06CC\u0646\u0647\u200C\u0647\u0627"), question.options.map((option, optionIndex) => /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        key: `q-${questionIndex}-opt-${optionIndex}`,
        flex: true,
        flexDirection: "row",
        flexWrap: "wrap",
        mb: "sm",
        style: {
          gap: 8
        }
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        flex: "1",
        minWidth: "160px"
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
        placeholder: "\u0639\u0646\u0648\u0627\u0646 \u06AF\u0632\u06CC\u0646\u0647",
        value: option.label,
        onChange: e => updateOption(questionIndex, optionIndex, "label", e.target.value)
      })), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        flex: "1",
        minWidth: "140px"
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
        placeholder: "value",
        value: option.value,
        onChange: e => updateOption(questionIndex, optionIndex, "value", e.target.value)
      })), /*#__PURE__*/React__default.default.createElement(designSystem.Button, {
        type: "button",
        size: "icon",
        variant: "text",
        color: "danger",
        onClick: () => removeOption(questionIndex, optionIndex)
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Icon, {
        icon: "Trash2"
      })))), /*#__PURE__*/React__default.default.createElement(designSystem.Button, {
        type: "button",
        size: "sm",
        variant: "text",
        onClick: () => addOption(questionIndex)
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Icon, {
        icon: "Plus"
      }), "\u0627\u0641\u0632\u0648\u062F\u0646 \u06AF\u0632\u06CC\u0646\u0647")) : null, /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
        mt: "default"
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Button, {
        type: "button",
        size: "sm",
        variant: "text",
        color: "danger",
        onClick: () => handleRemoveQuestion(questionIndex)
      }, /*#__PURE__*/React__default.default.createElement(designSystem.Icon, {
        icon: "Trash2"
      }), "\u062D\u0630\u0641 \u0633\u0648\u0627\u0644")));
    }), /*#__PURE__*/React__default.default.createElement(designSystem.Button, {
      type: "button",
      variant: "outlined",
      onClick: handleAddQuestion
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Icon, {
      icon: "Plus"
    }), "\u0627\u0641\u0632\u0648\u062F\u0646 \u0633\u0648\u0627\u0644")), /*#__PURE__*/React__default.default.createElement(designSystem.FormMessage, null, error?.message));
  };

  const STATUS_OPTIONS = [{
    value: "DRAFT",
    label: "پیش‌نویس"
  }, {
    value: "PUBLISHED",
    label: "منتشر شده"
  }, {
    value: "ARCHIVED",
    label: "آرشیو"
  }];
  const emptySegment = order => ({
    label: `بخش ${order}`,
    description: "",
    isRequired: true,
    content: "",
    temperature: 0.7
  });
  const parseEditorJson = raw => {
    if (!raw) {
      return {
        status: "DRAFT",
        segments: [emptySegment(1)]
      };
    }
    try {
      const parsed = JSON.parse(String(raw));
      return {
        status: parsed.status || "DRAFT",
        segments: Array.isArray(parsed.segments) && parsed.segments.length ? parsed.segments : [emptySegment(1)]
      };
    } catch {
      return {
        status: "DRAFT",
        segments: [emptySegment(1)]
      };
    }
  };
  const PromptDefinitionEditor = props => {
    const {
      property,
      record,
      onChange
    } = props;
    const path = property.path || property.propertyPath || "promptEditorJson";
    const error = record?.errors?.[path];
    const initial = parseEditorJson(record?.params?.[path]);
    const [status, setStatus] = React.useState(initial.status);
    const [segments, setSegments] = React.useState(initial.segments);
    const pushToForm = React.useCallback((nextStatus, nextSegments) => {
      setStatus(nextStatus);
      setSegments(nextSegments);
      onChange(path, JSON.stringify({
        status: nextStatus,
        segments: nextSegments
      }));
    }, [onChange, path]);
    const updateSegment = (index, patch) => {
      const next = segments.map((segment, i) => i === index ? {
        ...segment,
        ...patch
      } : segment);
      pushToForm(status, next);
    };
    const addSegment = () => {
      pushToForm(status, [...segments, emptySegment(segments.length + 1)]);
    };
    const removeSegment = index => {
      if (segments.length <= 1) {
        return;
      }
      pushToForm(status, segments.filter((_, i) => i !== index));
    };
    const selectedStatus = STATUS_OPTIONS.find(option => option.value === status) ?? STATUS_OPTIONS[0];
    return /*#__PURE__*/React__default.default.createElement(designSystem.FormGroup, {
      error: Boolean(error)
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, null, "\u0628\u062E\u0634\u200C\u0647\u0627 \u0648 \u0645\u062A\u0646 \u067E\u0631\u0627\u0645\u067E\u062A"), /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      mb: "default",
      size: "sm",
      color: "grey60"
    }, "\u062A\u0639\u062F\u0627\u062F \u0628\u062E\u0634\u200C\u0647\u0627 \u0631\u0627 \u0628\u0627 \xAB\u0627\u0641\u0632\u0648\u062F\u0646 \u0628\u062E\u0634\xBB \u0645\u0634\u062E\u0635 \u06A9\u0646\u06CC\u062F \u0648 \u0645\u062A\u0646 \u0647\u0631 \u0628\u062E\u0634 \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F. \u062A\u0631\u062A\u06CC\u0628 \u0628\u062E\u0634\u200C\u0647\u0627 \u0647\u0645\u0627\u0646 \u062A\u0631\u062A\u06CC\u0628 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u062F\u0631 AI \u0627\u0633\u062A (\u0628\u062E\u0634 \u06F1\u060C \u06F2\u060C \u06F3\u060C \u2026)."), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      mb: "lg",
      width: "240px"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      size: "sm"
    }, "\u0648\u0636\u0639\u06CC\u062A \u0646\u0633\u062E\u0647"), /*#__PURE__*/React__default.default.createElement(designSystem.Select, {
      value: selectedStatus,
      options: STATUS_OPTIONS,
      onChange: selected => {
        const nextStatus = selected?.value ?? "DRAFT";
        pushToForm(nextStatus, segments);
      }
    })), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      border: "default",
      borderRadius: "default",
      p: "default"
    }, segments.map((segment, index) => /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      key: `prompt-segment-${index}`,
      mb: "xxl",
      pb: "xxl",
      borderBottom: "default"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      mb: "default",
      fontWeight: "bold"
    }, "\u0628\u062E\u0634 ", index + 1), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      mb: "default"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      size: "sm"
    }, "\u0639\u0646\u0648\u0627\u0646 \u0628\u062E\u0634"), /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
      value: segment.label ?? "",
      onChange: e => updateSegment(index, {
        label: e.target.value
      })
    })), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      mb: "default"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      size: "sm"
    }, "\u062A\u0648\u0636\u06CC\u062D (\u0627\u062E\u062A\u06CC\u0627\u0631\u06CC)"), /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
      value: segment.description ?? "",
      onChange: e => updateSegment(index, {
        description: e.target.value
      })
    })), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      mb: "default",
      display: "flex",
      alignItems: "center"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.CheckBox, {
      checked: segment.isRequired !== false,
      onChange: () => updateSegment(index, {
        isRequired: segment.isRequired === false
      })
    }), /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      ml: "sm",
      size: "sm"
    }, "\u0645\u062D\u062A\u0648\u0627\u06CC \u0627\u06CC\u0646 \u0628\u062E\u0634 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A")), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      mb: "default",
      width: "240px"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      size: "sm"
    }, "Temperature "), /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
      type: "number",
      min: 0.1,
      max: 1,
      step: 0.1,
      value: segment.temperature ?? 0.7,
      onChange: e => updateSegment(index, {
        temperature: e.target.value
      })
    })), /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      mb: "default"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      size: "sm"
    }, "\u0645\u062A\u0646 \u067E\u0631\u0627\u0645\u067E\u062A"), /*#__PURE__*/React__default.default.createElement(designSystem.TextArea, {
      value: segment.content ?? "",
      onChange: e => updateSegment(index, {
        content: e.target.value
      }),
      rows: 8
    })), segments.length > 1 ? /*#__PURE__*/React__default.default.createElement(designSystem.Button, {
      type: "button",
      size: "sm",
      variant: "text",
      color: "danger",
      onClick: () => removeSegment(index)
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Icon, {
      icon: "Trash2"
    }), "\u062D\u0630\u0641 \u0628\u062E\u0634") : null)), /*#__PURE__*/React__default.default.createElement(designSystem.Button, {
      type: "button",
      variant: "outlined",
      onClick: addSegment
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Icon, {
      icon: "Plus"
    }), "\u0627\u0641\u0632\u0648\u062F\u0646 \u0628\u062E\u0634")), /*#__PURE__*/React__default.default.createElement(designSystem.FormMessage, null, error?.message));
  };

  const api = new adminjs.ApiClient();
  const readTemperatureMap = record => record?.params?.promptStepTemperatures ?? {};
  const BulkStepTemperatureAction = props => {
    const {
      action,
      resource,
      records
    } = props;
    const addNotice = adminjs.useNotice();
    const navigate = reactRouter.useNavigate();
    const [stepNumber, setStepNumber] = React.useState("1");
    const [temperature, setTemperature] = React.useState("0.7");
    const [submitting, setSubmitting] = React.useState(false);
    const [error, setError] = React.useState(null);
    const selectedCount = records?.length ?? 0;
    const mergedTemperatureMap = React.useMemo(() => {
      if (!records?.length) {
        return {};
      }
      return records.reduce((acc, record) => {
        const map = readTemperatureMap(record);
        for (const [step, value] of Object.entries(map)) {
          const key = String(step);
          if (acc[key] === undefined) {
            acc[key] = value;
          } else if (acc[key] !== value) {
            acc[key] = null;
          }
        }
        return acc;
      }, {});
    }, [records]);
    React.useEffect(() => {
      const step = String(parseInt(stepNumber, 10) || 1);
      const current = mergedTemperatureMap[step];
      if (current != null && selectedCount > 0) {
        setTemperature(String(current));
      }
    }, [mergedTemperatureMap, stepNumber, selectedCount]);
    const handleSubmit = async event => {
      event.preventDefault();
      setSubmitting(true);
      setError(null);
      const recordIds = (records ?? []).map(record => record?.id ?? record?.params?.id).filter(Boolean);
      if (!recordIds.length) {
        setError("هیچ تحلیلی انتخاب نشده است.");
        setSubmitting(false);
        return;
      }
      const formBody = new URLSearchParams();
      formBody.set("stepNumber", String(stepNumber));
      formBody.set("temperature", String(temperature));
      try {
        const response = await api.bulkAction({
          resourceId: resource.id,
          actionName: action.name,
          recordIds,
          params: {
            stepNumber: String(stepNumber),
            temperature: String(temperature)
          },
          data: formBody
        });
        const {
          notice,
          redirectUrl
        } = response.data ?? {};
        if (notice) {
          addNotice(notice);
        }
        if (redirectUrl) {
          navigate(redirectUrl);
        }
      } catch (err) {
        console.error("[BulkStepTemperatureAction]", err);
        setError("خطا در اعمال temperature. دوباره تلاش کنید.");
        addNotice({
          message: "خطا در اعمال temperature",
          type: "error"
        });
      } finally {
        setSubmitting(false);
      }
    };
    const stepHint = selectedCount === 1 && mergedTemperatureMap[String(stepNumber)] != null ? `مقدار فعلی بخش ${stepNumber} در پرامپت: ${mergedTemperatureMap[String(stepNumber)]}` : selectedCount > 1 && mergedTemperatureMap[String(stepNumber)] === null ? "تحلیل‌های انتخاب‌شده برای این بخش temperature متفاوت دارند." : null;
    return /*#__PURE__*/React__default.default.createElement(designSystem.Box, {
      variant: "white",
      p: "xxl"
    }, /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      mb: "lg",
      fontWeight: "bold"
    }, "\u062A\u0646\u0638\u06CC\u0645 temperature \u0628\u062E\u0634 \u067E\u0631\u0627\u0645\u067E\u062A (\u06AF\u0631\u0648\u0647\u06CC)"), /*#__PURE__*/React__default.default.createElement(designSystem.Text, {
      mb: "xl",
      size: "sm",
      color: "grey60"
    }, selectedCount, " \u062A\u062D\u0644\u06CC\u0644 \u0627\u0646\u062A\u062E\u0627\u0628 \u0634\u062F\u0647. \u067E\u0633 \u0627\u0632 \u0627\u0639\u0645\u0627\u0644\u060C \u062F\u0631 \xAB\u062A\u0639\u0631\u06CC\u0641 \u067E\u0631\u0627\u0645\u067E\u062A\xBB \u0647\u0645\u0627\u0646 \u0628\u062E\u0634 \u0628\u0647\u200C\u0631\u0648\u0632 \u0645\u06CC\u200C\u0634\u0648\u062F."), error ? /*#__PURE__*/React__default.default.createElement(designSystem.MessageBox, {
      mb: "lg",
      variant: "danger",
      message: error
    }) : null, stepHint ? /*#__PURE__*/React__default.default.createElement(designSystem.MessageBox, {
      mb: "lg",
      variant: "info",
      message: stepHint
    }) : null, /*#__PURE__*/React__default.default.createElement("form", {
      onSubmit: handleSubmit
    }, /*#__PURE__*/React__default.default.createElement(designSystem.FormGroup, null, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      required: true
    }, "\u0634\u0645\u0627\u0631\u0647 \u0628\u062E\u0634 (\u06F1\u060C \u06F2\u060C \u06F3\u060C \u2026)"), /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
      type: "number",
      min: 1,
      step: 1,
      value: stepNumber,
      onChange: e => setStepNumber(e.target.value),
      required: true
    })), /*#__PURE__*/React__default.default.createElement(designSystem.FormGroup, null, /*#__PURE__*/React__default.default.createElement(designSystem.Label, {
      required: true
    }, "Temperature (\u06F0.\u06F1 \u062A\u0627 \u06F1)"), /*#__PURE__*/React__default.default.createElement(designSystem.Input, {
      type: "number",
      min: 0.1,
      max: 1,
      step: 0.1,
      value: temperature,
      onChange: e => setTemperature(e.target.value),
      required: true
    })), /*#__PURE__*/React__default.default.createElement(designSystem.Button, {
      type: "submit",
      variant: "primary",
      disabled: submitting
    }, submitting ? "در حال اعمال…" : "اعمال برای تحلیل‌های انتخاب‌شده")));
  };

  const Edit = ({ property, record, onChange }) => {
      const { translateProperty } = adminjs.useTranslation();
      const { params } = record;
      const { custom } = property;
      const path = adminjs.flat.get(params, custom.filePathProperty);
      const key = adminjs.flat.get(params, custom.keyProperty);
      const file = adminjs.flat.get(params, custom.fileProperty);
      const [originalKey, setOriginalKey] = React.useState(key);
      const [filesToUpload, setFilesToUpload] = React.useState([]);
      React.useEffect(() => {
          // it means means that someone hit save and new file has been uploaded
          // in this case fliesToUpload should be cleared.
          // This happens when user turns off redirect after new/edit
          if ((typeof key === 'string' && key !== originalKey)
              || (typeof key !== 'string' && !originalKey)
              || (typeof key !== 'string' && Array.isArray(key) && key.length !== originalKey.length)) {
              setOriginalKey(key);
              setFilesToUpload([]);
          }
      }, [key, originalKey]);
      const onUpload = (files) => {
          setFilesToUpload(files);
          onChange(custom.fileProperty, files);
      };
      const handleRemove = () => {
          onChange(custom.fileProperty, null);
      };
      const handleMultiRemove = (singleKey) => {
          const index = (adminjs.flat.get(record.params, custom.keyProperty) || []).indexOf(singleKey);
          const filesToDelete = adminjs.flat.get(record.params, custom.filesToDeleteProperty) || [];
          if (path && path.length > 0) {
              const newPath = path.map((currentPath, i) => (i !== index ? currentPath : null));
              let newParams = adminjs.flat.set(record.params, custom.filesToDeleteProperty, [...filesToDelete, index]);
              newParams = adminjs.flat.set(newParams, custom.filePathProperty, newPath);
              onChange({
                  ...record,
                  params: newParams,
              });
          }
          else {
              // eslint-disable-next-line no-console
              console.log('You cannot remove file when there are no uploaded files yet');
          }
      };
      return (React__default.default.createElement(designSystem.FormGroup, null,
          React__default.default.createElement(designSystem.Label, null, translateProperty(property.label, property.resourceId)),
          React__default.default.createElement(designSystem.DropZone, { onChange: onUpload, multiple: custom.multiple, validate: {
                  mimeTypes: custom.mimeTypes,
                  maxSize: custom.maxSize,
              }, files: filesToUpload }),
          !custom.multiple && key && path && !filesToUpload.length && file !== null && (React__default.default.createElement(designSystem.DropZoneItem, { filename: key, src: path, onRemove: handleRemove })),
          custom.multiple && key && key.length && path ? (React__default.default.createElement(React__default.default.Fragment, null, key.map((singleKey, index) => {
              // when we remove items we set only path index to nulls.
              // key is still there. This is because
              // we have to maintain all the indexes. So here we simply filter out elements which
              // were removed and display only what was left
              const currentPath = path[index];
              return currentPath ? (React__default.default.createElement(designSystem.DropZoneItem, { key: singleKey, filename: singleKey, src: path[index], onRemove: () => handleMultiRemove(singleKey) })) : '';
          }))) : ''));
  };

  const AudioMimeTypes = [
      'audio/aac',
      'audio/midi',
      'audio/x-midi',
      'audio/mpeg',
      'audio/ogg',
      'application/ogg',
      'audio/opus',
      'audio/wav',
      'audio/webm',
      'audio/3gpp2',
  ];
  const ImageMimeTypes = [
      'image/bmp',
      'image/gif',
      'image/jpeg',
      'image/png',
      'image/svg+xml',
      'image/vnd.microsoft.icon',
      'image/tiff',
      'image/webp',
  ];

  // eslint-disable-next-line import/no-extraneous-dependencies
  const SingleFile = (props) => {
      const { name, path, mimeType, width } = props;
      if (path && path.length) {
          if (mimeType && ImageMimeTypes.includes(mimeType)) {
              return (React__default.default.createElement("img", { src: path, style: { maxHeight: width, maxWidth: width }, alt: name }));
          }
          if (mimeType && AudioMimeTypes.includes(mimeType)) {
              return (React__default.default.createElement("audio", { controls: true, src: path },
                  "Your browser does not support the",
                  React__default.default.createElement("code", null, "audio"),
                  React__default.default.createElement("track", { kind: "captions" })));
          }
      }
      return (React__default.default.createElement(designSystem.Box, null,
          React__default.default.createElement(designSystem.Button, { as: "a", href: path, ml: "default", size: "sm", rounded: true, target: "_blank" },
              React__default.default.createElement(designSystem.Icon, { icon: "DocumentDownload", color: "white", mr: "default" }),
              name)));
  };
  const File = ({ width, record, property }) => {
      const { custom } = property;
      let path = adminjs.flat.get(record?.params, custom.filePathProperty);
      if (!path) {
          return null;
      }
      const name = adminjs.flat.get(record?.params, custom.fileNameProperty ? custom.fileNameProperty : custom.keyProperty);
      const mimeType = custom.mimeTypeProperty
          && adminjs.flat.get(record?.params, custom.mimeTypeProperty);
      if (!property.custom.multiple) {
          if (custom.opts && custom.opts.baseUrl) {
              path = `${custom.opts.baseUrl}/${name}`;
          }
          return (React__default.default.createElement(SingleFile, { path: path, name: name, width: width, mimeType: mimeType }));
      }
      if (custom.opts && custom.opts.baseUrl) {
          const baseUrl = custom.opts.baseUrl || '';
          path = path.map((singlePath, index) => `${baseUrl}/${name[index]}`);
      }
      return (React__default.default.createElement(React__default.default.Fragment, null, path.map((singlePath, index) => (React__default.default.createElement(SingleFile, { key: singlePath, path: singlePath, name: name[index], width: width, mimeType: mimeType[index] })))));
  };

  const List = (props) => (React__default.default.createElement(File, { width: 100, ...props }));

  const Show = (props) => {
      const { property } = props;
      const { translateProperty } = adminjs.useTranslation();
      return (React__default.default.createElement(designSystem.FormGroup, null,
          React__default.default.createElement(designSystem.Label, null, translateProperty(property.label, property.resourceId)),
          React__default.default.createElement(File, { width: "100%", ...props })));
  };

  AdminJS.UserComponents = {};
  AdminJS.UserComponents.DownloadFileAttachment = DownloadFileAttachment;
  AdminJS.UserComponents.AsyncRecordActionLoader = AsyncRecordActionLoader;
  AdminJS.UserComponents.ProfileFieldKeyMultiSelect = ProfileFieldKeyMultiSelect;
  AdminJS.UserComponents.FormQuestionOptionsEditor = FormQuestionOptionsEditor;
  AdminJS.UserComponents.FollowUpFormQuestionsEditor = FollowUpFormQuestionsEditor;
  AdminJS.UserComponents.PromptDefinitionEditor = PromptDefinitionEditor;
  AdminJS.UserComponents.BulkStepTemperatureAction = BulkStepTemperatureAction;
  AdminJS.UserComponents.UploadEditComponent = Edit;
  AdminJS.UserComponents.UploadListComponent = List;
  AdminJS.UserComponents.UploadShowComponent = Show;

})(React, AdminJSDesignSystem, ReactRouter, AdminJS);
//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYnVuZGxlLmpzIiwic291cmNlcyI6WyIuLi9zcmMvYWRtaW4tY29tcG9uZW50cy9Eb3dubG9hZEZpbGVBdHRhY2htZW50LmpzeCIsIi4uL3NyYy9hZG1pbi1jb21wb25lbnRzL0FzeW5jUmVjb3JkQWN0aW9uTG9hZGVyLmpzeCIsIi4uL3NyYy9hZG1pbi1jb21wb25lbnRzL1Byb2ZpbGVGaWVsZEtleU11bHRpU2VsZWN0LmpzeCIsIi4uL3NyYy9hZG1pbi1jb21wb25lbnRzL0Zvcm1RdWVzdGlvbk9wdGlvbnNFZGl0b3IuanN4IiwiLi4vc3JjL2FkbWluLWNvbXBvbmVudHMvRm9sbG93VXBGb3JtUXVlc3Rpb25zRWRpdG9yLmpzeCIsIi4uL3NyYy9hZG1pbi1jb21wb25lbnRzL1Byb21wdERlZmluaXRpb25FZGl0b3IuanN4IiwiLi4vc3JjL2FkbWluLWNvbXBvbmVudHMvQnVsa1N0ZXBUZW1wZXJhdHVyZUFjdGlvbi5qc3giLCIuLi9ub2RlX21vZHVsZXMvQGFkbWluanMvdXBsb2FkL2J1aWxkL2ZlYXR1cmVzL3VwbG9hZC1maWxlL2NvbXBvbmVudHMvVXBsb2FkRWRpdENvbXBvbmVudC5qcyIsIi4uL25vZGVfbW9kdWxlcy9AYWRtaW5qcy91cGxvYWQvYnVpbGQvZmVhdHVyZXMvdXBsb2FkLWZpbGUvdHlwZXMvbWltZS10eXBlcy50eXBlLmpzIiwiLi4vbm9kZV9tb2R1bGVzL0BhZG1pbmpzL3VwbG9hZC9idWlsZC9mZWF0dXJlcy91cGxvYWQtZmlsZS9jb21wb25lbnRzL2ZpbGUuanMiLCIuLi9ub2RlX21vZHVsZXMvQGFkbWluanMvdXBsb2FkL2J1aWxkL2ZlYXR1cmVzL3VwbG9hZC1maWxlL2NvbXBvbmVudHMvVXBsb2FkTGlzdENvbXBvbmVudC5qcyIsIi4uL25vZGVfbW9kdWxlcy9AYWRtaW5qcy91cGxvYWQvYnVpbGQvZmVhdHVyZXMvdXBsb2FkLWZpbGUvY29tcG9uZW50cy9VcGxvYWRTaG93Q29tcG9uZW50LmpzIiwiZW50cnkuanMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IFJlYWN0LCB7IHVzZUVmZmVjdCwgdXNlU3RhdGUgfSBmcm9tIFwicmVhY3RcIjtcbmltcG9ydCB7IExvYWRlciwgTWVzc2FnZUJveCB9IGZyb20gXCJAYWRtaW5qcy9kZXNpZ24tc3lzdGVtXCI7XG5pbXBvcnQgeyB1c2VOYXZpZ2F0ZSB9IGZyb20gXCJyZWFjdC1yb3V0ZXJcIjtcblxuY29uc3Qgbm9ybWFsaXplVXBsb2FkUGF0aCA9IChmaWxlUGF0aCkgPT4ge1xuICBpZiAoIWZpbGVQYXRoIHx8IHR5cGVvZiBmaWxlUGF0aCAhPT0gXCJzdHJpbmdcIikge1xuICAgIHJldHVybiBudWxsO1xuICB9XG5cbiAgY29uc3Qgbm9ybWFsaXplZCA9IGZpbGVQYXRoLnJlcGxhY2VBbGwoXCJcXFxcXCIsIFwiL1wiKTtcbiAgY29uc3QgdXBsb2Fkc0luZGV4ID0gbm9ybWFsaXplZC5pbmRleE9mKFwidXBsb2Fkcy9cIik7XG5cbiAgaWYgKHVwbG9hZHNJbmRleCAhPT0gLTEpIHtcbiAgICByZXR1cm4gYC8ke25vcm1hbGl6ZWQuc2xpY2UodXBsb2Fkc0luZGV4KX1gO1xuICB9XG5cbiAgcmV0dXJuIG5vcm1hbGl6ZWQuc3RhcnRzV2l0aChcIi9cIikgPyBub3JtYWxpemVkIDogYC8ke25vcm1hbGl6ZWR9YDtcbn07XG5cbmNvbnN0IERvd25sb2FkRmlsZUF0dGFjaG1lbnQgPSAocHJvcHMpID0+IHtcbiAgY29uc3QgbmF2aWdhdGUgPSB1c2VOYXZpZ2F0ZSgpO1xuICBjb25zdCBbZXJyb3IsIHNldEVycm9yXSA9IHVzZVN0YXRlKG51bGwpO1xuXG4gIHVzZUVmZmVjdCgoKSA9PiB7XG4gICAgY29uc3QgcHVibGljUGF0aCA9IG5vcm1hbGl6ZVVwbG9hZFBhdGgocHJvcHMucmVjb3JkPy5wYXJhbXM/LmZpbGVQYXRoKTtcblxuICAgIGlmICghcHVibGljUGF0aCkge1xuICAgICAgc2V0RXJyb3IoXCLZgdin24zZhNuMINio2LHYp9uMINiv2KfZhtmE2YjYryDZiNis2YjYryDZhtiv2KfYsdivXCIpO1xuICAgICAgcmV0dXJuIHVuZGVmaW5lZDtcbiAgICB9XG5cbiAgICBjb25zdCBmaWxlTmFtZSA9XG4gICAgICBwcm9wcy5yZWNvcmQ/LnBhcmFtcz8ub3JpZ2luYWxOYW1lIHx8XG4gICAgICBwcm9wcy5yZWNvcmQ/LnBhcmFtcz8uZmlsZU5hbWUgfHxcbiAgICAgIHBhdGhCYXNlbmFtZShwdWJsaWNQYXRoKTtcblxuICAgIGNvbnN0IGRvd25sb2FkVXJsID0gYC9kb3dubG9hZC11cGxvYWQ/cGF0aD0ke2VuY29kZVVSSUNvbXBvbmVudChcbiAgICAgIHB1YmxpY1BhdGguc2xpY2UoMSksXG4gICAgKX1gO1xuXG4gICAgY29uc3QgbGluayA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoXCJhXCIpO1xuICAgIGxpbmsuaHJlZiA9IGRvd25sb2FkVXJsO1xuICAgIGxpbmsuc2V0QXR0cmlidXRlKFwiZG93bmxvYWRcIiwgZmlsZU5hbWUpO1xuICAgIGxpbmsucmVsID0gXCJub29wZW5lclwiO1xuICAgIGRvY3VtZW50LmJvZHkuYXBwZW5kQ2hpbGQobGluayk7XG4gICAgbGluay5jbGljaygpO1xuICAgIGxpbmsucmVtb3ZlKCk7XG5cbiAgICBjb25zdCB0aW1lciA9IHdpbmRvdy5zZXRUaW1lb3V0KCgpID0+IHtcbiAgICAgIG5hdmlnYXRlKC0xKTtcbiAgICB9LCAyMDApO1xuXG4gICAgcmV0dXJuICgpID0+IHtcbiAgICAgIHdpbmRvdy5jbGVhclRpbWVvdXQodGltZXIpO1xuICAgIH07XG4gIH0sIFtuYXZpZ2F0ZSwgcHJvcHMucmVjb3JkXSk7XG5cbiAgaWYgKGVycm9yKSB7XG4gICAgcmV0dXJuIDxNZXNzYWdlQm94IHZhcmlhbnQ9XCJkYW5nZXJcIiBtZXNzYWdlPXtlcnJvcn0gLz47XG4gIH1cblxuICByZXR1cm4gPExvYWRlciAvPjtcbn07XG5cbmNvbnN0IHBhdGhCYXNlbmFtZSA9IChmaWxlUGF0aCkgPT4ge1xuICBjb25zdCBwYXJ0cyA9IFN0cmluZyhmaWxlUGF0aCkuc3BsaXQoXCIvXCIpO1xuICByZXR1cm4gcGFydHNbcGFydHMubGVuZ3RoIC0gMV0gfHwgXCJkb3dubG9hZFwiO1xufTtcblxuZXhwb3J0IGRlZmF1bHQgRG93bmxvYWRGaWxlQXR0YWNobWVudDtcbiIsImltcG9ydCBSZWFjdCwgeyB1c2VFZmZlY3QsIHVzZVJlZiwgdXNlU3RhdGUgfSBmcm9tIFwicmVhY3RcIjtcbmltcG9ydCB7IEJveCwgSDMsIEljb24sIE1lc3NhZ2VCb3gsIFRleHQgfSBmcm9tIFwiQGFkbWluanMvZGVzaWduLXN5c3RlbVwiO1xuaW1wb3J0IHsgQXBpQ2xpZW50LCB1c2VOb3RpY2UgfSBmcm9tIFwiYWRtaW5qc1wiO1xuaW1wb3J0IHsgdXNlTmF2aWdhdGUgfSBmcm9tIFwicmVhY3Qtcm91dGVyXCI7XG5cbmNvbnN0IGFwaSA9IG5ldyBBcGlDbGllbnQoKTtcblxuY29uc3QgTE9BRElOR19DT1BZID0ge1xuICBnZW5lcmF0ZUluc2lnaHQ6IHtcbiAgICB0aXRsZTogXCLYr9ixINit2KfZhCDYr9ix24zYp9mB2Kog2KrYrdmE24zZhCBBSeKAplwiLFxuICAgIGhpbnQ6IFwi2YTYt9mB2KfZiyDYtdio2LEg2qnZhtuM2K8uINin24zZhiDYr9ix2K7ZiNin2LPYqiDZhdmF2qnZhiDYp9iz2Kog2KrYpyDbjNqpINiv2YLbjNmC2Ycg2LfZiNmEINio2qnYtNivLlwiLFxuICB9LFxuICBnZW5lcmF0ZUluZHVzdHJ5SW5zaWdodDoge1xuICAgIHRpdGxlOiBcItiv2LEg2K3Yp9mEINiv2LHbjNin2YHYqiDYqtit2YTbjNmEINi12YbYudiq4oCmXCIsXG4gICAgaGludDogXCLZhNi32YHYp9mLINi12KjYsSDaqdmG24zYry4g2KfbjNmGINiv2LHYrtmI2KfYs9iqINmF2YXaqdmGINin2LPYqiDYqtinINiv2Ygg2K/ZgtuM2YLZhyDYt9mI2YQg2Kjaqdi02K8uXCIsXG4gIH0sXG59O1xuXG5jb25zdCBBc3luY1JlY29yZEFjdGlvbkxvYWRlciA9IChwcm9wcykgPT4ge1xuICBjb25zdCB7IGFjdGlvbiwgcmVjb3JkLCByZXNvdXJjZSB9ID0gcHJvcHM7XG4gIGNvbnN0IGFkZE5vdGljZSA9IHVzZU5vdGljZSgpO1xuICBjb25zdCBuYXZpZ2F0ZSA9IHVzZU5hdmlnYXRlKCk7XG4gIGNvbnN0IHN0YXJ0ZWRSZWYgPSB1c2VSZWYoZmFsc2UpO1xuICBjb25zdCBbZXJyb3IsIHNldEVycm9yXSA9IHVzZVN0YXRlKG51bGwpO1xuXG4gIGNvbnN0IGNvcHkgPVxuICAgIExPQURJTkdfQ09QWVthY3Rpb24/Lm5hbWVdID8/IHtcbiAgICAgIHRpdGxlOiBcItiv2LEg2K3Yp9mEINin2YbYrNin2YUg2LnZhdmE24zYp9iq4oCmXCIsXG4gICAgICBoaW50OiBcItmE2LfZgdin2Ysg2LXYqNixINqp2YbbjNivLlwiLFxuICAgIH07XG5cbiAgdXNlRWZmZWN0KCgpID0+IHtcbiAgICBpZiAoc3RhcnRlZFJlZi5jdXJyZW50KSB7XG4gICAgICByZXR1cm4gdW5kZWZpbmVkO1xuICAgIH1cbiAgICBzdGFydGVkUmVmLmN1cnJlbnQgPSB0cnVlO1xuXG4gICAgbGV0IGNhbmNlbGxlZCA9IGZhbHNlO1xuXG4gICAgY29uc3QgcnVuID0gYXN5bmMgKCkgPT4ge1xuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3QgcmVzcG9uc2UgPSBhd2FpdCBhcGkucmVjb3JkQWN0aW9uKFxuICAgICAgICAgIHtcbiAgICAgICAgICAgIHJlc291cmNlSWQ6IHJlc291cmNlLmlkLFxuICAgICAgICAgICAgcmVjb3JkSWQ6IHJlY29yZC5pZCxcbiAgICAgICAgICAgIGFjdGlvbk5hbWU6IGFjdGlvbi5uYW1lLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgeyBtZXRob2Q6IFwicG9zdFwiIH0sXG4gICAgICAgICk7XG5cbiAgICAgICAgaWYgKGNhbmNlbGxlZCkge1xuICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHsgbm90aWNlLCByZWRpcmVjdFVybCB9ID0gcmVzcG9uc2UuZGF0YSA/PyB7fTtcblxuICAgICAgICBpZiAobm90aWNlKSB7XG4gICAgICAgICAgYWRkTm90aWNlKG5vdGljZSk7XG4gICAgICAgIH1cblxuICAgICAgICBpZiAocmVkaXJlY3RVcmwpIHtcbiAgICAgICAgICBuYXZpZ2F0ZShyZWRpcmVjdFVybCk7XG4gICAgICAgIH1cbiAgICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgICBpZiAoY2FuY2VsbGVkKSB7XG4gICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG4gICAgICAgIGNvbnNvbGUuZXJyb3IoXCJbQXN5bmNSZWNvcmRBY3Rpb25Mb2FkZXJdXCIsIGVycik7XG4gICAgICAgIHNldEVycm9yKFwi2K7Yt9inINiv2LEg2KfZhtis2KfZhSDYr9ix2K7ZiNin2LPYqi4g2K/ZiNio2KfYsdmHINiq2YTYp9i0INqp2YbbjNivLlwiKTtcbiAgICAgICAgYWRkTm90aWNlKHtcbiAgICAgICAgICBtZXNzYWdlOiBcItiu2LfYpyDYr9ixINin2YbYrNin2YUg2K/Ysdiu2YjYp9iz2KpcIixcbiAgICAgICAgICB0eXBlOiBcImVycm9yXCIsXG4gICAgICAgIH0pO1xuICAgICAgfVxuICAgIH07XG5cbiAgICBydW4oKTtcblxuICAgIHJldHVybiAoKSA9PiB7XG4gICAgICBjYW5jZWxsZWQgPSB0cnVlO1xuICAgIH07XG4gIH0sIFthY3Rpb24ubmFtZSwgYWRkTm90aWNlLCBuYXZpZ2F0ZSwgcmVjb3JkLmlkLCByZXNvdXJjZS5pZF0pO1xuXG4gIGlmIChlcnJvcikge1xuICAgIHJldHVybiAoXG4gICAgICA8Qm94IHA9XCJ4eGxcIj5cbiAgICAgICAgPE1lc3NhZ2VCb3ggdmFyaWFudD1cImRhbmdlclwiIG1lc3NhZ2U9e2Vycm9yfSAvPlxuICAgICAgPC9Cb3g+XG4gICAgKTtcbiAgfVxuXG4gIHJldHVybiAoXG4gICAgPEJveFxuICAgICAgZmxleFxuICAgICAgdmFyaWFudD1cImdyZXlcIlxuICAgICAgYWxpZ25JdGVtcz1cImNlbnRlclwiXG4gICAgICBqdXN0aWZ5Q29udGVudD1cImNlbnRlclwiXG4gICAgICBmbGV4RGlyZWN0aW9uPVwiY29sdW1uXCJcbiAgICAgIHA9XCJ4eGxcIlxuICAgICAgbWluSGVpZ2h0PXszMjB9XG4gICAgPlxuICAgICAgPEljb24gaWNvbj1cIkxvYWRlclwiIHNwaW4gc2l6ZT17NDh9IC8+XG4gICAgICA8SDMgbXQ9XCJsZ1wiPntjb3B5LnRpdGxlfTwvSDM+XG4gICAgICA8VGV4dCBtdD1cImRlZmF1bHRcIiBvcGFjaXR5PXswLjh9PlxuICAgICAgICB7Y29weS5oaW50fVxuICAgICAgPC9UZXh0PlxuICAgIDwvQm94PlxuICApO1xufTtcblxuZXhwb3J0IGRlZmF1bHQgQXN5bmNSZWNvcmRBY3Rpb25Mb2FkZXI7XG4iLCJpbXBvcnQgUmVhY3QsIHsgdXNlQ2FsbGJhY2ssIHVzZVN0YXRlIH0gZnJvbSBcInJlYWN0XCI7XG5pbXBvcnQgeyBCb3gsIEZvcm1Hcm91cCwgRm9ybU1lc3NhZ2UsIExhYmVsLCBUZXh0IH0gZnJvbSBcIkBhZG1pbmpzL2Rlc2lnbi1zeXN0ZW1cIjtcblxuY29uc3Qgbm9ybWFsaXplU2NhbGFyID0gKHJhdykgPT4ge1xuICBpZiAocmF3ID09IG51bGwgfHwgcmF3ID09PSBcIlwiKSB7XG4gICAgcmV0dXJuIFtdO1xuICB9XG5cbiAgaWYgKHR5cGVvZiByYXcgPT09IFwic3RyaW5nXCIpIHtcbiAgICBjb25zdCB0cmltbWVkID0gcmF3LnRyaW0oKTtcbiAgICBpZiAoIXRyaW1tZWQpIHtcbiAgICAgIHJldHVybiBbXTtcbiAgICB9XG5cbiAgICBpZiAodHJpbW1lZC5zdGFydHNXaXRoKFwiW1wiKSkge1xuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3QgcGFyc2VkID0gSlNPTi5wYXJzZSh0cmltbWVkKTtcbiAgICAgICAgaWYgKEFycmF5LmlzQXJyYXkocGFyc2VkKSkge1xuICAgICAgICAgIHJldHVybiBwYXJzZWQubWFwKChpdGVtKSA9PiBTdHJpbmcoaXRlbSkudHJpbSgpKS5maWx0ZXIoQm9vbGVhbik7XG4gICAgICAgIH1cbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICByZXR1cm4gW3RyaW1tZWRdO1xuICAgICAgfVxuICAgIH1cblxuICAgIHJldHVybiBbdHJpbW1lZF07XG4gIH1cblxuICBpZiAoQXJyYXkuaXNBcnJheShyYXcpKSB7XG4gICAgcmV0dXJuIHJhdy5tYXAoKGl0ZW0pID0+IFN0cmluZyhpdGVtKS50cmltKCkpLmZpbHRlcihCb29sZWFuKTtcbiAgfVxuXG4gIGlmICh0eXBlb2YgcmF3ID09PSBcIm9iamVjdFwiKSB7XG4gICAgcmV0dXJuIE9iamVjdC52YWx1ZXMocmF3KVxuICAgICAgLm1hcCgoaXRlbSkgPT4gU3RyaW5nKGl0ZW0pLnRyaW0oKSlcbiAgICAgIC5maWx0ZXIoQm9vbGVhbik7XG4gIH1cblxuICByZXR1cm4gW1N0cmluZyhyYXcpLnRyaW0oKV0uZmlsdGVyKEJvb2xlYW4pO1xufTtcblxuLyoqIEFkbWluSlMgZmxhdC5zZXQgc3RvcmVzIGFycmF5cyBhcyBgcGF0aC4wYCwgYHBhdGguMWAsIOKApiBub3QgYWx3YXlzIGBwYXRoYCBhcyBhcnJheSAqL1xuY29uc3QgZ2V0U2VsZWN0ZWRGcm9tUmVjb3JkUGFyYW1zID0gKHBhcmFtcywgcGF0aCkgPT4ge1xuICBpZiAoIXBhcmFtcykge1xuICAgIHJldHVybiBbXTtcbiAgfVxuXG4gIGNvbnN0IGRpcmVjdCA9IG5vcm1hbGl6ZVNjYWxhcihwYXJhbXNbcGF0aF0pO1xuICBpZiAoZGlyZWN0Lmxlbmd0aCkge1xuICAgIHJldHVybiBbLi4ubmV3IFNldChkaXJlY3QpXTtcbiAgfVxuXG4gIGNvbnN0IGZsYXRQcmVmaXggPSBgJHtwYXRofS5gO1xuICBjb25zdCBmcm9tRmxhdCA9IE9iamVjdC5rZXlzKHBhcmFtcylcbiAgICAuZmlsdGVyKChrZXkpID0+IGtleS5zdGFydHNXaXRoKGZsYXRQcmVmaXgpKVxuICAgIC5zb3J0KChsZWZ0LCByaWdodCkgPT4ge1xuICAgICAgY29uc3QgbGVmdEluZGV4ID0gTnVtYmVyKGxlZnQuc2xpY2UoZmxhdFByZWZpeC5sZW5ndGgpKTtcbiAgICAgIGNvbnN0IHJpZ2h0SW5kZXggPSBOdW1iZXIocmlnaHQuc2xpY2UoZmxhdFByZWZpeC5sZW5ndGgpKTtcbiAgICAgIHJldHVybiBsZWZ0SW5kZXggLSByaWdodEluZGV4O1xuICAgIH0pXG4gICAgLm1hcCgoa2V5KSA9PiBTdHJpbmcocGFyYW1zW2tleV0gPz8gXCJcIikudHJpbSgpKVxuICAgIC5maWx0ZXIoQm9vbGVhbik7XG5cbiAgcmV0dXJuIFsuLi5uZXcgU2V0KGZyb21GbGF0KV07XG59O1xuXG5jb25zdCBQcm9maWxlRmllbGRLZXlNdWx0aVNlbGVjdCA9IChwcm9wcykgPT4ge1xuICBjb25zdCB7IHByb3BlcnR5LCByZWNvcmQsIG9uQ2hhbmdlIH0gPSBwcm9wcztcbiAgY29uc3QgcGF0aCA9IHByb3BlcnR5LnBhdGggfHwgcHJvcGVydHkucHJvcGVydHlQYXRoIHx8IFwicHJvZmlsZUZpZWxkS2V5c1wiO1xuICBjb25zdCBvcHRpb25zID0gcHJvcGVydHkuYXZhaWxhYmxlVmFsdWVzID8/IHByb3BlcnR5LnByb3BzPy5hdmFpbGFibGVWYWx1ZXMgPz8gW107XG4gIGNvbnN0IGVycm9yID0gcmVjb3JkPy5lcnJvcnM/LltwYXRoXTtcblxuICBjb25zdCBbc2VsZWN0ZWRLZXlzLCBzZXRTZWxlY3RlZEtleXNdID0gdXNlU3RhdGUoKCkgPT5cbiAgICBnZXRTZWxlY3RlZEZyb21SZWNvcmRQYXJhbXMocmVjb3JkPy5wYXJhbXMsIHBhdGgpLFxuICApO1xuXG4gIGNvbnN0IHNlbGVjdGVkU2V0ID0gbmV3IFNldChzZWxlY3RlZEtleXMpO1xuXG4gIGNvbnN0IGFwcGx5U2VsZWN0aW9uID0gdXNlQ2FsbGJhY2soXG4gICAgKG5leHRLZXlzKSA9PiB7XG4gICAgICBjb25zdCB1bmlxdWUgPSBbLi4ubmV3IFNldChuZXh0S2V5cy5maWx0ZXIoQm9vbGVhbikpXTtcbiAgICAgIHNldFNlbGVjdGVkS2V5cyh1bmlxdWUpO1xuICAgICAgb25DaGFuZ2UocGF0aCwgdW5pcXVlKTtcbiAgICB9LFxuICAgIFtvbkNoYW5nZSwgcGF0aF0sXG4gICk7XG5cbiAgY29uc3QgaGFuZGxlVG9nZ2xlID0gKHZhbHVlKSA9PiB7XG4gICAgY29uc3QgbmV4dCA9IHNlbGVjdGVkU2V0Lmhhcyh2YWx1ZSlcbiAgICAgID8gc2VsZWN0ZWRLZXlzLmZpbHRlcigoaXRlbSkgPT4gaXRlbSAhPT0gdmFsdWUpXG4gICAgICA6IFsuLi5zZWxlY3RlZEtleXMsIHZhbHVlXTtcbiAgICBhcHBseVNlbGVjdGlvbihuZXh0KTtcbiAgfTtcblxuICByZXR1cm4gKFxuICAgIDxGb3JtR3JvdXAgZXJyb3I9e0Jvb2xlYW4oZXJyb3IpfT5cbiAgICAgIDxMYWJlbCByZXF1aXJlZD17cHJvcGVydHkuaXNSZXF1aXJlZH0+UHJvZmlsZSBGaWVsZCBLZXk8L0xhYmVsPlxuICAgICAgPFRleHQgbWI9XCJkZWZhdWx0XCIgc2l6ZT1cInNtXCIgY29sb3I9XCJncmV5NjBcIj5cbiAgICAgICAg2YXbjOKAjNiq2YjYp9mG24zYryDahtmG2K8g2YHbjNmE2K8g2b7YsdmI2YHYp9uM2YQg2LHYpyDZh9mF4oCM2LLZhdin2YYg2KfZhtiq2K7Yp9ioINqp2YbbjNiv2Jsg2KjYsdin24wg2YfYsSDZhdmI2LHYryDbjNqpXG4gICAgICAgINix2qnZiNix2K8g2KzYr9inINiw2K7bjNix2Ycg2YXbjOKAjNi02YjYry5cbiAgICAgIDwvVGV4dD5cbiAgICAgIDxCb3hcbiAgICAgICAgbWF4SGVpZ2h0PXszNjB9XG4gICAgICAgIG92ZXJmbG93WT1cImF1dG9cIlxuICAgICAgICBwPVwiZGVmYXVsdFwiXG4gICAgICAgIGJvcmRlcj1cImRlZmF1bHRcIlxuICAgICAgICBib3JkZXJSYWRpdXM9XCJkZWZhdWx0XCJcbiAgICAgID5cbiAgICAgICAge29wdGlvbnMubWFwKChvcHRpb24pID0+IHtcbiAgICAgICAgICBjb25zdCBpbnB1dElkID0gYCR7cGF0aH0tJHtvcHRpb24udmFsdWV9YDtcbiAgICAgICAgICBjb25zdCBjaGVja2VkID0gc2VsZWN0ZWRTZXQuaGFzKG9wdGlvbi52YWx1ZSk7XG5cbiAgICAgICAgICByZXR1cm4gKFxuICAgICAgICAgICAgPEJveCBrZXk9e29wdGlvbi52YWx1ZX0gbWI9XCJzbVwiPlxuICAgICAgICAgICAgICA8bGFiZWxcbiAgICAgICAgICAgICAgICBodG1sRm9yPXtpbnB1dElkfVxuICAgICAgICAgICAgICAgIHN0eWxlPXt7XG4gICAgICAgICAgICAgICAgICBjdXJzb3I6IFwicG9pbnRlclwiLFxuICAgICAgICAgICAgICAgICAgZGlzcGxheTogXCJmbGV4XCIsXG4gICAgICAgICAgICAgICAgICBhbGlnbkl0ZW1zOiBcImZsZXgtc3RhcnRcIixcbiAgICAgICAgICAgICAgICAgIGdhcDogOCxcbiAgICAgICAgICAgICAgICB9fVxuICAgICAgICAgICAgICA+XG4gICAgICAgICAgICAgICAgPGlucHV0XG4gICAgICAgICAgICAgICAgICB0eXBlPVwiY2hlY2tib3hcIlxuICAgICAgICAgICAgICAgICAgaWQ9e2lucHV0SWR9XG4gICAgICAgICAgICAgICAgICBuYW1lPXtgJHtwYXRofS4ke29wdGlvbi52YWx1ZX1gfVxuICAgICAgICAgICAgICAgICAgY2hlY2tlZD17Y2hlY2tlZH1cbiAgICAgICAgICAgICAgICAgIG9uQ2hhbmdlPXsoKSA9PiBoYW5kbGVUb2dnbGUob3B0aW9uLnZhbHVlKX1cbiAgICAgICAgICAgICAgICAgIHN0eWxlPXt7IG1hcmdpblRvcDogNCwgZmxleFNocmluazogMCB9fVxuICAgICAgICAgICAgICAgIC8+XG4gICAgICAgICAgICAgICAgPFRleHQgYXM9XCJzcGFuXCI+e29wdGlvbi5sYWJlbH08L1RleHQ+XG4gICAgICAgICAgICAgIDwvbGFiZWw+XG4gICAgICAgICAgICA8L0JveD5cbiAgICAgICAgICApO1xuICAgICAgICB9KX1cbiAgICAgIDwvQm94PlxuICAgICAgPFRleHQgbXQ9XCJzbVwiIHNpemU9XCJzbVwiIGNvbG9yPVwiZ3JleTYwXCI+XG4gICAgICAgIHtzZWxlY3RlZEtleXMubGVuZ3RofSDZhdmI2LHYryDYp9mG2KrYrtin2Kgg2LTYr9mHXG4gICAgICA8L1RleHQ+XG4gICAgICA8Rm9ybU1lc3NhZ2U+e2Vycm9yPy5tZXNzYWdlfTwvRm9ybU1lc3NhZ2U+XG4gICAgPC9Gb3JtR3JvdXA+XG4gICk7XG59O1xuXG5leHBvcnQgZGVmYXVsdCBQcm9maWxlRmllbGRLZXlNdWx0aVNlbGVjdDtcbiIsImltcG9ydCBSZWFjdCwgeyB1c2VDYWxsYmFjaywgdXNlRWZmZWN0LCB1c2VNZW1vLCB1c2VTdGF0ZSB9IGZyb20gXCJyZWFjdFwiO1xuaW1wb3J0IHtcbiAgQm94LFxuICBCdXR0b24sXG4gIEZvcm1Hcm91cCxcbiAgRm9ybU1lc3NhZ2UsXG4gIEljb24sXG4gIElucHV0LFxuICBMYWJlbCxcbiAgU2VsZWN0LFxuICBUZXh0LFxufSBmcm9tIFwiQGFkbWluanMvZGVzaWduLXN5c3RlbVwiO1xuXG5jb25zdCBDSE9JQ0VfVFlQRVMgPSBuZXcgU2V0KFtcIlJBRElPXCIsIFwiQ0hFQ0tCT1hcIl0pO1xuXG5jb25zdCBTQ09SRV9PUFRJT05TID0gW1xuICB7IHZhbHVlOiBcIlwiLCBsYWJlbDogXCLigJRcIiB9LFxuICB7IHZhbHVlOiBcIjFcIiwgbGFiZWw6IFwiMVwiIH0sXG4gIHsgdmFsdWU6IFwiMlwiLCBsYWJlbDogXCIyXCIgfSxcbiAgeyB2YWx1ZTogXCIzXCIsIGxhYmVsOiBcIjNcIiB9LFxuICB7IHZhbHVlOiBcIjRcIiwgbGFiZWw6IFwiNFwiIH0sXG4gIHsgdmFsdWU6IFwiNVwiLCBsYWJlbDogXCI1XCIgfSxcbl07XG5cbmNvbnN0IGVtcHR5Um93ID0gKG9yZGVyKSA9PiAoe1xuICBsYWJlbDogXCJcIixcbiAgdmFsdWU6IFwiXCIsXG4gIHNjb3JlOiBcIlwiLFxuICBvcmRlcjogb3JkZXIgPz8gMSxcbn0pO1xuXG5jb25zdCBwYXJzZU9wdGlvbnNKc29uID0gKHJhdykgPT4ge1xuICBpZiAocmF3ID09IG51bGwgfHwgcmF3ID09PSBcIlwiKSB7XG4gICAgcmV0dXJuIFtdO1xuICB9XG5cbiAgaWYgKHR5cGVvZiByYXcgPT09IFwic3RyaW5nXCIpIHtcbiAgICBjb25zdCB0cmltbWVkID0gcmF3LnRyaW0oKTtcbiAgICBpZiAoIXRyaW1tZWQpIHtcbiAgICAgIHJldHVybiBbXTtcbiAgICB9XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IHBhcnNlZCA9IEpTT04ucGFyc2UodHJpbW1lZCk7XG4gICAgICByZXR1cm4gQXJyYXkuaXNBcnJheShwYXJzZWQpID8gcGFyc2VkIDogW107XG4gICAgfSBjYXRjaCB7XG4gICAgICByZXR1cm4gW107XG4gICAgfVxuICB9XG5cbiAgaWYgKEFycmF5LmlzQXJyYXkocmF3KSkge1xuICAgIHJldHVybiByYXc7XG4gIH1cblxuICByZXR1cm4gW107XG59O1xuXG5jb25zdCBub3JtYWxpemVSb3dzID0gKHJvd3MpID0+XG4gIHJvd3MubWFwKChyb3csIGluZGV4KSA9PiAoe1xuICAgIGxhYmVsOiBTdHJpbmcocm93Py5sYWJlbCA/PyBcIlwiKSxcbiAgICB2YWx1ZTogU3RyaW5nKHJvdz8udmFsdWUgPz8gXCJcIiksXG4gICAgc2NvcmU6XG4gICAgICByb3c/LnNjb3JlID09PSBudWxsIHx8IHJvdz8uc2NvcmUgPT09IHVuZGVmaW5lZCB8fCByb3c/LnNjb3JlID09PSBcIlwiXG4gICAgICAgID8gXCJcIlxuICAgICAgICA6IFN0cmluZyhyb3cuc2NvcmUpLFxuICAgIG9yZGVyOlxuICAgICAgcm93Py5vcmRlciA9PT0gbnVsbCB8fCByb3c/Lm9yZGVyID09PSB1bmRlZmluZWQgfHwgcm93Py5vcmRlciA9PT0gXCJcIlxuICAgICAgICA/IGluZGV4ICsgMVxuICAgICAgICA6IE51bWJlcihyb3cub3JkZXIpIHx8IGluZGV4ICsgMSxcbiAgfSkpO1xuXG5jb25zdCBGb3JtUXVlc3Rpb25PcHRpb25zRWRpdG9yID0gKHByb3BzKSA9PiB7XG4gIGNvbnN0IHsgcHJvcGVydHksIHJlY29yZCwgb25DaGFuZ2UgfSA9IHByb3BzO1xuICBjb25zdCBwYXRoID0gcHJvcGVydHkucGF0aCB8fCBwcm9wZXJ0eS5wcm9wZXJ0eVBhdGggfHwgXCJvcHRpb25zSnNvblwiO1xuICBjb25zdCBlcnJvciA9IHJlY29yZD8uZXJyb3JzPy5bcGF0aF07XG5cbiAgY29uc3QgcXVlc3Rpb25UeXBlID0gU3RyaW5nKHJlY29yZD8ucGFyYW1zPy50eXBlID8/IFwiXCIpO1xuICBjb25zdCBpc1Njb3JlZCA9XG4gICAgcmVjb3JkPy5wYXJhbXM/LmlzU2NvcmVkID09PSB0cnVlIHx8XG4gICAgcmVjb3JkPy5wYXJhbXM/LmlzU2NvcmVkID09PSBcInRydWVcIiB8fFxuICAgIHJlY29yZD8ucGFyYW1zPy5pc1Njb3JlZCA9PT0gXCJvblwiIHx8XG4gICAgcmVjb3JkPy5wYXJhbXM/LmlzU2NvcmVkID09PSAxO1xuICBjb25zdCB3ZWlnaHRSYXcgPSByZWNvcmQ/LnBhcmFtcz8ud2VpZ2h0O1xuICBjb25zdCBoYXNXZWlnaHQgPVxuICAgIHdlaWdodFJhdyAhPT0gbnVsbCAmJlxuICAgIHdlaWdodFJhdyAhPT0gdW5kZWZpbmVkICYmXG4gICAgU3RyaW5nKHdlaWdodFJhdykudHJpbSgpICE9PSBcIlwiO1xuICBjb25zdCByZXF1aXJlc1Njb3JlID0gaXNTY29yZWQgJiYgaGFzV2VpZ2h0O1xuICBjb25zdCBpc0Nob2ljZVR5cGUgPSBDSE9JQ0VfVFlQRVMuaGFzKHF1ZXN0aW9uVHlwZSk7XG5cbiAgY29uc3QgW3Jvd3MsIHNldFJvd3NdID0gdXNlU3RhdGUoKCkgPT5cbiAgICBub3JtYWxpemVSb3dzKHBhcnNlT3B0aW9uc0pzb24ocmVjb3JkPy5wYXJhbXM/LltwYXRoXSkpLFxuICApO1xuXG4gIGNvbnN0IHB1c2hUb0Zvcm0gPSB1c2VDYWxsYmFjayhcbiAgICAobmV4dFJvd3MpID0+IHtcbiAgICAgIGNvbnN0IG5vcm1hbGl6ZWQgPSBub3JtYWxpemVSb3dzKG5leHRSb3dzKTtcbiAgICAgIHNldFJvd3Mobm9ybWFsaXplZCk7XG4gICAgICBvbkNoYW5nZShwYXRoLCBKU09OLnN0cmluZ2lmeShub3JtYWxpemVkKSk7XG4gICAgfSxcbiAgICBbb25DaGFuZ2UsIHBhdGhdLFxuICApO1xuXG4gIGNvbnN0IGhhbmRsZUZpZWxkQ2hhbmdlID0gKGluZGV4LCBmaWVsZCwgdmFsdWUpID0+IHtcbiAgICBjb25zdCBuZXh0ID0gcm93cy5tYXAoKHJvdywgaSkgPT5cbiAgICAgIGkgPT09IGluZGV4ID8geyAuLi5yb3csIFtmaWVsZF06IHZhbHVlIH0gOiByb3csXG4gICAgKTtcbiAgICBwdXNoVG9Gb3JtKG5leHQpO1xuICB9O1xuXG4gIGNvbnN0IGhhbmRsZUFkZFJvdyA9ICgpID0+IHtcbiAgICBwdXNoVG9Gb3JtKFsuLi5yb3dzLCBlbXB0eVJvdyhyb3dzLmxlbmd0aCArIDEpXSk7XG4gIH07XG5cbiAgY29uc3QgaGFuZGxlUmVtb3ZlUm93ID0gKGluZGV4KSA9PiB7XG4gICAgY29uc3QgbmV4dCA9IHJvd3NcbiAgICAgIC5maWx0ZXIoKF8sIGkpID0+IGkgIT09IGluZGV4KVxuICAgICAgLm1hcCgocm93LCBpKSA9PiAoeyAuLi5yb3csIG9yZGVyOiBpICsgMSB9KSk7XG4gICAgcHVzaFRvRm9ybShuZXh0KTtcbiAgfTtcblxuICB1c2VFZmZlY3QoKCkgPT4ge1xuICAgIGlmICghaXNDaG9pY2VUeXBlICYmIHJvd3MubGVuZ3RoID4gMCkge1xuICAgICAgcHVzaFRvRm9ybShbXSk7XG4gICAgfVxuICB9LCBbaXNDaG9pY2VUeXBlLCByb3dzLmxlbmd0aCwgcHVzaFRvRm9ybV0pO1xuXG4gIGNvbnN0IGhpbnQgPSB1c2VNZW1vKCgpID0+IHtcbiAgICBpZiAoIWlzQ2hvaWNlVHlwZSkge1xuICAgICAgcmV0dXJuIFwi2KjYsdin24wg2LPZiNin2YTYp9iqINmF2KrZhtuMINuM2Kcg2LnYr9iv24wg2q/YstuM2YbZh+KAjNin24wg2YTYp9iy2YUg2YbbjNiz2KouXCI7XG4gICAgfVxuICAgIGlmIChyZXF1aXJlc1Njb3JlKSB7XG4gICAgICByZXR1cm4gXCLYp9uM2YYg2LPZiNin2YQg2KfZhdiq24zYp9iy24wg2KfYs9iq2Jsg2KjYsdin24wg2YfYsSDar9iy24zZhtmHINmG2YXYsdmHICjbsSDYqtinINu1KSDYp9mE2LLYp9mF24wg2KfYs9iqLlwiO1xuICAgIH1cbiAgICByZXR1cm4gXCLYudmG2YjYp9mGINmIINmF2YLYr9in2LEg2YfYsSDar9iy24zZhtmHINix2Kcg2YjYp9ix2K8g2qnZhtuM2K8uXCI7XG4gIH0sIFtpc0Nob2ljZVR5cGUsIHJlcXVpcmVzU2NvcmVdKTtcblxuICBpZiAoIWlzQ2hvaWNlVHlwZSkge1xuICAgIHJldHVybiAoXG4gICAgICA8Rm9ybUdyb3VwPlxuICAgICAgICA8TGFiZWw+2q/YstuM2YbZh+KAjNmH2KfbjCDYs9mI2KfZhDwvTGFiZWw+XG4gICAgICAgIDxUZXh0IHNpemU9XCJzbVwiIGNvbG9yPVwiZ3JleTYwXCI+XG4gICAgICAgICAge2hpbnR9XG4gICAgICAgIDwvVGV4dD5cbiAgICAgIDwvRm9ybUdyb3VwPlxuICAgICk7XG4gIH1cblxuICByZXR1cm4gKFxuICAgIDxGb3JtR3JvdXAgZXJyb3I9e0Jvb2xlYW4oZXJyb3IpfT5cbiAgICAgIDxMYWJlbD7ar9iy24zZhtmH4oCM2YfYp9uMINiz2YjYp9mEPC9MYWJlbD5cbiAgICAgIDxUZXh0IG1iPVwiZGVmYXVsdFwiIHNpemU9XCJzbVwiIGNvbG9yPVwiZ3JleTYwXCI+XG4gICAgICAgIHtoaW50fVxuICAgICAgPC9UZXh0PlxuXG4gICAgICA8Qm94IGJvcmRlcj1cImRlZmF1bHRcIiBib3JkZXJSYWRpdXM9XCJkZWZhdWx0XCIgcD1cImRlZmF1bHRcIj5cbiAgICAgICAge3Jvd3MubGVuZ3RoID09PSAwID8gKFxuICAgICAgICAgIDxUZXh0IHNpemU9XCJzbVwiIGNvbG9yPVwiZ3JleTYwXCIgbWI9XCJkZWZhdWx0XCI+XG4gICAgICAgICAgICDZh9mG2YjYsiDar9iy24zZhtmH4oCM2KfbjCDYp9i22KfZgdmHINmG2LTYr9mHINin2LPYqi5cbiAgICAgICAgICA8L1RleHQ+XG4gICAgICAgICkgOiAoXG4gICAgICAgICAgcm93cy5tYXAoKHJvdywgaW5kZXgpID0+IChcbiAgICAgICAgICAgIDxCb3hcbiAgICAgICAgICAgICAga2V5PXtgb3B0aW9uLXJvdy0ke2luZGV4fWB9XG4gICAgICAgICAgICAgIG1iPVwibGdcIlxuICAgICAgICAgICAgICBwYj1cImxnXCJcbiAgICAgICAgICAgICAgYm9yZGVyQm90dG9tPVwiZGVmYXVsdFwiXG4gICAgICAgICAgICA+XG4gICAgICAgICAgICAgIDxCb3ggZmxleCBmbGV4RGlyZWN0aW9uPVwicm93XCIgZmxleFdyYXA9XCJ3cmFwXCIgc3R5bGU9e3sgZ2FwOiAxMiB9fT5cbiAgICAgICAgICAgICAgICA8Qm94IGZsZXg9XCIxXCIgbWluV2lkdGg9XCIyMDBweFwiPlxuICAgICAgICAgICAgICAgICAgPExhYmVsIHNpemU9XCJzbVwiPti52YbZiNin2YYg2q/YstuM2YbZhzwvTGFiZWw+XG4gICAgICAgICAgICAgICAgICA8SW5wdXRcbiAgICAgICAgICAgICAgICAgICAgdmFsdWU9e3Jvdy5sYWJlbH1cbiAgICAgICAgICAgICAgICAgICAgb25DaGFuZ2U9eyhlKSA9PlxuICAgICAgICAgICAgICAgICAgICAgIGhhbmRsZUZpZWxkQ2hhbmdlKGluZGV4LCBcImxhYmVsXCIsIGUudGFyZ2V0LnZhbHVlKVxuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAvPlxuICAgICAgICAgICAgICAgIDwvQm94PlxuICAgICAgICAgICAgICAgIDxCb3ggZmxleD1cIjFcIiBtaW5XaWR0aD1cIjE2MHB4XCI+XG4gICAgICAgICAgICAgICAgICA8TGFiZWwgc2l6ZT1cInNtXCI+2YXZgtiv2KfYsSAodmFsdWUpPC9MYWJlbD5cbiAgICAgICAgICAgICAgICAgIDxJbnB1dFxuICAgICAgICAgICAgICAgICAgICB2YWx1ZT17cm93LnZhbHVlfVxuICAgICAgICAgICAgICAgICAgICBvbkNoYW5nZT17KGUpID0+XG4gICAgICAgICAgICAgICAgICAgICAgaGFuZGxlRmllbGRDaGFuZ2UoaW5kZXgsIFwidmFsdWVcIiwgZS50YXJnZXQudmFsdWUpXG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgIC8+XG4gICAgICAgICAgICAgICAgPC9Cb3g+XG4gICAgICAgICAgICAgICAgPEJveCB3aWR0aD1cIjEwMHB4XCI+XG4gICAgICAgICAgICAgICAgICA8TGFiZWwgc2l6ZT1cInNtXCI+2KrYsdiq24zYqDwvTGFiZWw+XG4gICAgICAgICAgICAgICAgICA8SW5wdXRcbiAgICAgICAgICAgICAgICAgICAgdHlwZT1cIm51bWJlclwiXG4gICAgICAgICAgICAgICAgICAgIHZhbHVlPXtyb3cub3JkZXJ9XG4gICAgICAgICAgICAgICAgICAgIG9uQ2hhbmdlPXsoZSkgPT5cbiAgICAgICAgICAgICAgICAgICAgICBoYW5kbGVGaWVsZENoYW5nZShpbmRleCwgXCJvcmRlclwiLCBlLnRhcmdldC52YWx1ZSlcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgLz5cbiAgICAgICAgICAgICAgICA8L0JveD5cbiAgICAgICAgICAgICAgICB7cmVxdWlyZXNTY29yZSA/IChcbiAgICAgICAgICAgICAgICAgIDxCb3ggd2lkdGg9XCIxMjBweFwiPlxuICAgICAgICAgICAgICAgICAgICA8TGFiZWwgc2l6ZT1cInNtXCI+2YbZhdix2Yc8L0xhYmVsPlxuICAgICAgICAgICAgICAgICAgICA8U2VsZWN0XG4gICAgICAgICAgICAgICAgICAgICAgdmFsdWU9e1xuICAgICAgICAgICAgICAgICAgICAgICAgU0NPUkVfT1BUSU9OUy5maW5kKFxuICAgICAgICAgICAgICAgICAgICAgICAgICAob3B0KSA9PiBvcHQudmFsdWUgPT09IFN0cmluZyhyb3cuc2NvcmUpLFxuICAgICAgICAgICAgICAgICAgICAgICAgKSA/PyBTQ09SRV9PUFRJT05TWzBdXG4gICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICAgIG9wdGlvbnM9e1NDT1JFX09QVElPTlMuZmlsdGVyKChvcHQpID0+IG9wdC52YWx1ZSAhPT0gXCJcIil9XG4gICAgICAgICAgICAgICAgICAgICAgb25DaGFuZ2U9eyhzZWxlY3RlZCkgPT5cbiAgICAgICAgICAgICAgICAgICAgICAgIGhhbmRsZUZpZWxkQ2hhbmdlKFxuICAgICAgICAgICAgICAgICAgICAgICAgICBpbmRleCxcbiAgICAgICAgICAgICAgICAgICAgICAgICAgXCJzY29yZVwiLFxuICAgICAgICAgICAgICAgICAgICAgICAgICBzZWxlY3RlZD8udmFsdWUgPz8gXCJcIixcbiAgICAgICAgICAgICAgICAgICAgICAgIClcbiAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIC8+XG4gICAgICAgICAgICAgICAgICA8L0JveD5cbiAgICAgICAgICAgICAgICApIDogbnVsbH1cbiAgICAgICAgICAgICAgICA8Qm94IGRpc3BsYXk9XCJmbGV4XCIgYWxpZ25JdGVtcz1cImZsZXgtZW5kXCI+XG4gICAgICAgICAgICAgICAgICA8QnV0dG9uXG4gICAgICAgICAgICAgICAgICAgIHR5cGU9XCJidXR0b25cIlxuICAgICAgICAgICAgICAgICAgICBzaXplPVwiaWNvblwiXG4gICAgICAgICAgICAgICAgICAgIHZhcmlhbnQ9XCJ0ZXh0XCJcbiAgICAgICAgICAgICAgICAgICAgY29sb3I9XCJkYW5nZXJcIlxuICAgICAgICAgICAgICAgICAgICBvbkNsaWNrPXsoKSA9PiBoYW5kbGVSZW1vdmVSb3coaW5kZXgpfVxuICAgICAgICAgICAgICAgICAgICB0aXRsZT1cItit2LDZgSDar9iy24zZhtmHXCJcbiAgICAgICAgICAgICAgICAgID5cbiAgICAgICAgICAgICAgICAgICAgPEljb24gaWNvbj1cIlRyYXNoMlwiIC8+XG4gICAgICAgICAgICAgICAgICA8L0J1dHRvbj5cbiAgICAgICAgICAgICAgICA8L0JveD5cbiAgICAgICAgICAgICAgPC9Cb3g+XG4gICAgICAgICAgICA8L0JveD5cbiAgICAgICAgICApKVxuICAgICAgICApfVxuXG4gICAgICAgIDxCdXR0b24gdHlwZT1cImJ1dHRvblwiIHZhcmlhbnQ9XCJvdXRsaW5lZFwiIG9uQ2xpY2s9e2hhbmRsZUFkZFJvd30+XG4gICAgICAgICAgPEljb24gaWNvbj1cIlBsdXNcIiAvPlxuICAgICAgICAgINin2YHYstmI2K/ZhiDar9iy24zZhtmHXG4gICAgICAgIDwvQnV0dG9uPlxuICAgICAgPC9Cb3g+XG5cbiAgICAgIDxGb3JtTWVzc2FnZT57ZXJyb3I/Lm1lc3NhZ2V9PC9Gb3JtTWVzc2FnZT5cbiAgICA8L0Zvcm1Hcm91cD5cbiAgKTtcbn07XG5cbmV4cG9ydCBkZWZhdWx0IEZvcm1RdWVzdGlvbk9wdGlvbnNFZGl0b3I7XG4iLCJpbXBvcnQgUmVhY3QsIHsgdXNlQ2FsbGJhY2ssIHVzZVN0YXRlIH0gZnJvbSBcInJlYWN0XCI7XG5pbXBvcnQge1xuICBCb3gsXG4gIEJ1dHRvbixcbiAgQ2hlY2tCb3gsXG4gIEZvcm1Hcm91cCxcbiAgRm9ybU1lc3NhZ2UsXG4gIEljb24sXG4gIElucHV0LFxuICBMYWJlbCxcbiAgU2VsZWN0LFxuICBUZXh0LFxufSBmcm9tIFwiQGFkbWluanMvZGVzaWduLXN5c3RlbVwiO1xuXG5jb25zdCBDSE9JQ0VfVFlQRVMgPSBuZXcgU2V0KFtcIlJBRElPXCIsIFwiQ0hFQ0tCT1hcIl0pO1xuXG5jb25zdCBERUZBVUxUX1RZUEVfT1BUSU9OUyA9IFtcbiAgeyB2YWx1ZTogXCJSQURJT1wiLCBsYWJlbDogXCLYsdin2K/bjNmI24zbjFwiIH0sXG4gIHsgdmFsdWU6IFwiQ0hFQ0tCT1hcIiwgbGFiZWw6IFwi2obaqeKAjNio2KfaqdizXCIgfSxcbiAgeyB2YWx1ZTogXCJURVhUXCIsIGxhYmVsOiBcItmF2KrZhlwiIH0sXG5dO1xuXG5jb25zdCBlbXB0eU9wdGlvbiA9ICgpID0+ICh7IGxhYmVsOiBcIlwiLCB2YWx1ZTogXCJcIiB9KTtcblxuY29uc3QgZW1wdHlRdWVzdGlvbiA9IChvcmRlcikgPT4gKHtcbiAgbGFiZWw6IFwiXCIsXG4gIHR5cGU6IFwiUkFESU9cIixcbiAgcmVxdWlyZWQ6IHRydWUsXG4gIG9yZGVyOiBvcmRlciA/PyAxLFxuICBvcHRpb25zOiBbZW1wdHlPcHRpb24oKV0sXG59KTtcblxuY29uc3QgcGFyc2VRdWVzdGlvbnNKc29uID0gKHJhdykgPT4ge1xuICBpZiAocmF3ID09IG51bGwgfHwgcmF3ID09PSBcIlwiKSB7XG4gICAgcmV0dXJuIFtdO1xuICB9XG5cbiAgdHJ5IHtcbiAgICBjb25zdCBwYXJzZWQgPSBKU09OLnBhcnNlKFN0cmluZyhyYXcpKTtcbiAgICByZXR1cm4gQXJyYXkuaXNBcnJheShwYXJzZWQpID8gcGFyc2VkIDogW107XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiBbXTtcbiAgfVxufTtcblxuY29uc3Qgbm9ybWFsaXplUXVlc3Rpb25zID0gKHF1ZXN0aW9ucykgPT5cbiAgcXVlc3Rpb25zLm1hcCgocXVlc3Rpb24sIGluZGV4KSA9PiAoe1xuICAgIGxhYmVsOiBTdHJpbmcocXVlc3Rpb24/LmxhYmVsID8/IFwiXCIpLFxuICAgIHR5cGU6IFN0cmluZyhxdWVzdGlvbj8udHlwZSA/PyBcIlJBRElPXCIpLFxuICAgIHJlcXVpcmVkOlxuICAgICAgcXVlc3Rpb24/LnJlcXVpcmVkID09PSBmYWxzZSB8fFxuICAgICAgcXVlc3Rpb24/LnJlcXVpcmVkID09PSBcImZhbHNlXCIgfHxcbiAgICAgIHF1ZXN0aW9uPy5yZXF1aXJlZCA9PT0gXCIwXCJcbiAgICAgICAgPyBmYWxzZVxuICAgICAgICA6IHRydWUsXG4gICAgb3JkZXI6XG4gICAgICBxdWVzdGlvbj8ub3JkZXIgPT09IG51bGwgfHwgcXVlc3Rpb24/Lm9yZGVyID09PSB1bmRlZmluZWQgfHwgcXVlc3Rpb24/Lm9yZGVyID09PSBcIlwiXG4gICAgICAgID8gaW5kZXggKyAxXG4gICAgICAgIDogTnVtYmVyKHF1ZXN0aW9uLm9yZGVyKSB8fCBpbmRleCArIDEsXG4gICAgb3B0aW9uczogQXJyYXkuaXNBcnJheShxdWVzdGlvbj8ub3B0aW9ucylcbiAgICAgID8gcXVlc3Rpb24ub3B0aW9ucy5tYXAoKG9wdCkgPT4gKHtcbiAgICAgICAgICBsYWJlbDogU3RyaW5nKG9wdD8ubGFiZWwgPz8gXCJcIiksXG4gICAgICAgICAgdmFsdWU6IFN0cmluZyhvcHQ/LnZhbHVlID8/IFwiXCIpLFxuICAgICAgICB9KSlcbiAgICAgIDogW10sXG4gIH0pKTtcblxuY29uc3QgRm9sbG93VXBGb3JtUXVlc3Rpb25zRWRpdG9yID0gKHByb3BzKSA9PiB7XG4gIGNvbnN0IHsgcHJvcGVydHksIHJlY29yZCwgb25DaGFuZ2UgfSA9IHByb3BzO1xuICBjb25zdCBwYXRoID0gcHJvcGVydHkucGF0aCB8fCBwcm9wZXJ0eS5wcm9wZXJ0eVBhdGggfHwgXCJxdWVzdGlvbnNKc29uXCI7XG4gIGNvbnN0IHR5cGVPcHRpb25zID0gcHJvcGVydHkucHJvcHM/LnR5cGVPcHRpb25zID8/IERFRkFVTFRfVFlQRV9PUFRJT05TO1xuICBjb25zdCBlcnJvciA9IHJlY29yZD8uZXJyb3JzPy5bcGF0aF07XG5cbiAgY29uc3QgW3F1ZXN0aW9ucywgc2V0UXVlc3Rpb25zXSA9IHVzZVN0YXRlKCgpID0+XG4gICAgbm9ybWFsaXplUXVlc3Rpb25zKHBhcnNlUXVlc3Rpb25zSnNvbihyZWNvcmQ/LnBhcmFtcz8uW3BhdGhdKSksXG4gICk7XG5cbiAgY29uc3QgcHVzaFRvRm9ybSA9IHVzZUNhbGxiYWNrKFxuICAgIChuZXh0UXVlc3Rpb25zKSA9PiB7XG4gICAgICBjb25zdCBub3JtYWxpemVkID0gbm9ybWFsaXplUXVlc3Rpb25zKG5leHRRdWVzdGlvbnMpO1xuICAgICAgc2V0UXVlc3Rpb25zKG5vcm1hbGl6ZWQpO1xuICAgICAgb25DaGFuZ2UocGF0aCwgSlNPTi5zdHJpbmdpZnkobm9ybWFsaXplZCkpO1xuICAgIH0sXG4gICAgW29uQ2hhbmdlLCBwYXRoXSxcbiAgKTtcblxuICBjb25zdCB1cGRhdGVRdWVzdGlvbiA9IChpbmRleCwgcGF0Y2gpID0+IHtcbiAgICBjb25zdCBuZXh0ID0gcXVlc3Rpb25zLm1hcCgocXVlc3Rpb24sIGkpID0+XG4gICAgICBpID09PSBpbmRleCA/IHsgLi4ucXVlc3Rpb24sIC4uLnBhdGNoIH0gOiBxdWVzdGlvbixcbiAgICApO1xuICAgIHB1c2hUb0Zvcm0obmV4dCk7XG4gIH07XG5cbiAgY29uc3QgaGFuZGxlQWRkUXVlc3Rpb24gPSAoKSA9PiB7XG4gICAgcHVzaFRvRm9ybShbLi4ucXVlc3Rpb25zLCBlbXB0eVF1ZXN0aW9uKHF1ZXN0aW9ucy5sZW5ndGggKyAxKV0pO1xuICB9O1xuXG4gIGNvbnN0IGhhbmRsZVJlbW92ZVF1ZXN0aW9uID0gKGluZGV4KSA9PiB7XG4gICAgY29uc3QgbmV4dCA9IHF1ZXN0aW9uc1xuICAgICAgLmZpbHRlcigoXywgaSkgPT4gaSAhPT0gaW5kZXgpXG4gICAgICAubWFwKChxdWVzdGlvbiwgaSkgPT4gKHsgLi4ucXVlc3Rpb24sIG9yZGVyOiBpICsgMSB9KSk7XG4gICAgcHVzaFRvRm9ybShuZXh0KTtcbiAgfTtcblxuICBjb25zdCB1cGRhdGVPcHRpb24gPSAocXVlc3Rpb25JbmRleCwgb3B0aW9uSW5kZXgsIGZpZWxkLCB2YWx1ZSkgPT4ge1xuICAgIGNvbnN0IHF1ZXN0aW9uID0gcXVlc3Rpb25zW3F1ZXN0aW9uSW5kZXhdO1xuICAgIGNvbnN0IG9wdGlvbnMgPSBxdWVzdGlvbi5vcHRpb25zLm1hcCgob3B0aW9uLCBpKSA9PlxuICAgICAgaSA9PT0gb3B0aW9uSW5kZXggPyB7IC4uLm9wdGlvbiwgW2ZpZWxkXTogdmFsdWUgfSA6IG9wdGlvbixcbiAgICApO1xuICAgIHVwZGF0ZVF1ZXN0aW9uKHF1ZXN0aW9uSW5kZXgsIHsgb3B0aW9ucyB9KTtcbiAgfTtcblxuICBjb25zdCBhZGRPcHRpb24gPSAocXVlc3Rpb25JbmRleCkgPT4ge1xuICAgIGNvbnN0IHF1ZXN0aW9uID0gcXVlc3Rpb25zW3F1ZXN0aW9uSW5kZXhdO1xuICAgIHVwZGF0ZVF1ZXN0aW9uKHF1ZXN0aW9uSW5kZXgsIHtcbiAgICAgIG9wdGlvbnM6IFsuLi5xdWVzdGlvbi5vcHRpb25zLCBlbXB0eU9wdGlvbigpXSxcbiAgICB9KTtcbiAgfTtcblxuICBjb25zdCByZW1vdmVPcHRpb24gPSAocXVlc3Rpb25JbmRleCwgb3B0aW9uSW5kZXgpID0+IHtcbiAgICBjb25zdCBxdWVzdGlvbiA9IHF1ZXN0aW9uc1txdWVzdGlvbkluZGV4XTtcbiAgICBjb25zdCBvcHRpb25zID0gcXVlc3Rpb24ub3B0aW9ucy5maWx0ZXIoKF8sIGkpID0+IGkgIT09IG9wdGlvbkluZGV4KTtcbiAgICB1cGRhdGVRdWVzdGlvbihxdWVzdGlvbkluZGV4LCB7XG4gICAgICBvcHRpb25zOiBvcHRpb25zLmxlbmd0aCA/IG9wdGlvbnMgOiBbZW1wdHlPcHRpb24oKV0sXG4gICAgfSk7XG4gIH07XG5cbiAgcmV0dXJuIChcbiAgICA8Rm9ybUdyb3VwIGVycm9yPXtCb29sZWFuKGVycm9yKX0+XG4gICAgICA8TGFiZWw+2LPZiNin2YTYp9iqINmB2LHZhTwvTGFiZWw+XG4gICAgICA8VGV4dCBtYj1cImRlZmF1bHRcIiBzaXplPVwic21cIiBjb2xvcj1cImdyZXk2MFwiPlxuICAgICAgICDZh9ixINiz2YjYp9mEINix2Kcg2KjYpyDZhtmI2Lkg2Ygg2q/YstuM2YbZh+KAjNmH2KcgKNio2LHYp9uMINix2KfYr9uM2Ygv2obaqeKAjNio2KfaqdizKSDYqti52LHbjNmBINqp2YbbjNiv2Jsg2YfZhdmHINio2KdcbiAgICAgICAg24zaqSDYsNiu24zYsdmHINir2KjYqiDZhduM4oCM2LTZiNmG2K8uXG4gICAgICA8L1RleHQ+XG5cbiAgICAgIDxCb3ggYm9yZGVyPVwiZGVmYXVsdFwiIGJvcmRlclJhZGl1cz1cImRlZmF1bHRcIiBwPVwiZGVmYXVsdFwiPlxuICAgICAgICB7cXVlc3Rpb25zLmxlbmd0aCA9PT0gMCA/IChcbiAgICAgICAgICA8VGV4dCBzaXplPVwic21cIiBjb2xvcj1cImdyZXk2MFwiIG1iPVwiZGVmYXVsdFwiPlxuICAgICAgICAgICAg2YfZhtmI2LIg2LPZiNin2YTbjCDYp9i22KfZgdmHINmG2LTYr9mHINin2LPYqi5cbiAgICAgICAgICA8L1RleHQ+XG4gICAgICAgICkgOiAoXG4gICAgICAgICAgcXVlc3Rpb25zLm1hcCgocXVlc3Rpb24sIHF1ZXN0aW9uSW5kZXgpID0+IHtcbiAgICAgICAgICAgIGNvbnN0IGlzQ2hvaWNlID0gQ0hPSUNFX1RZUEVTLmhhcyhxdWVzdGlvbi50eXBlKTtcbiAgICAgICAgICAgIGNvbnN0IHNlbGVjdGVkVHlwZSA9XG4gICAgICAgICAgICAgIHR5cGVPcHRpb25zLmZpbmQoKG9wdCkgPT4gb3B0LnZhbHVlID09PSBxdWVzdGlvbi50eXBlKSA/P1xuICAgICAgICAgICAgICB0eXBlT3B0aW9uc1swXTtcblxuICAgICAgICAgICAgcmV0dXJuIChcbiAgICAgICAgICAgICAgPEJveFxuICAgICAgICAgICAgICAgIGtleT17YGZvbGxvdy11cC1xdWVzdGlvbi0ke3F1ZXN0aW9uSW5kZXh9YH1cbiAgICAgICAgICAgICAgICBtYj1cInh4bFwiXG4gICAgICAgICAgICAgICAgcGI9XCJ4eGxcIlxuICAgICAgICAgICAgICAgIGJvcmRlckJvdHRvbT1cImRlZmF1bHRcIlxuICAgICAgICAgICAgICA+XG4gICAgICAgICAgICAgICAgPFRleHQgbWI9XCJkZWZhdWx0XCIgZm9udFdlaWdodD1cImJvbGRcIj5cbiAgICAgICAgICAgICAgICAgINiz2YjYp9mEIHtxdWVzdGlvbkluZGV4ICsgMX1cbiAgICAgICAgICAgICAgICA8L1RleHQ+XG5cbiAgICAgICAgICAgICAgICA8Qm94XG4gICAgICAgICAgICAgICAgICBmbGV4XG4gICAgICAgICAgICAgICAgICBmbGV4RGlyZWN0aW9uPVwicm93XCJcbiAgICAgICAgICAgICAgICAgIGZsZXhXcmFwPVwid3JhcFwiXG4gICAgICAgICAgICAgICAgICBtYj1cImRlZmF1bHRcIlxuICAgICAgICAgICAgICAgICAgc3R5bGU9e3sgZ2FwOiAxMiB9fVxuICAgICAgICAgICAgICAgID5cbiAgICAgICAgICAgICAgICAgIDxCb3ggZmxleD1cIjFcIiBtaW5XaWR0aD1cIjIyMHB4XCI+XG4gICAgICAgICAgICAgICAgICAgIDxMYWJlbCBzaXplPVwic21cIj7Zhdiq2YYg2LPZiNin2YQ8L0xhYmVsPlxuICAgICAgICAgICAgICAgICAgICA8SW5wdXRcbiAgICAgICAgICAgICAgICAgICAgICB2YWx1ZT17cXVlc3Rpb24ubGFiZWx9XG4gICAgICAgICAgICAgICAgICAgICAgb25DaGFuZ2U9eyhlKSA9PlxuICAgICAgICAgICAgICAgICAgICAgICAgdXBkYXRlUXVlc3Rpb24ocXVlc3Rpb25JbmRleCwgeyBsYWJlbDogZS50YXJnZXQudmFsdWUgfSlcbiAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIC8+XG4gICAgICAgICAgICAgICAgICA8L0JveD5cbiAgICAgICAgICAgICAgICAgIDxCb3ggd2lkdGg9XCIxODBweFwiPlxuICAgICAgICAgICAgICAgICAgICA8TGFiZWwgc2l6ZT1cInNtXCI+2YbZiNi5PC9MYWJlbD5cbiAgICAgICAgICAgICAgICAgICAgPFNlbGVjdFxuICAgICAgICAgICAgICAgICAgICAgIHZhbHVlPXtzZWxlY3RlZFR5cGV9XG4gICAgICAgICAgICAgICAgICAgICAgb3B0aW9ucz17dHlwZU9wdGlvbnN9XG4gICAgICAgICAgICAgICAgICAgICAgb25DaGFuZ2U9eyhzZWxlY3RlZCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgdHlwZSA9IHNlbGVjdGVkPy52YWx1ZSA/PyBcIlJBRElPXCI7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBwYXRjaCA9IHsgdHlwZSB9O1xuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKCFDSE9JQ0VfVFlQRVMuaGFzKHR5cGUpKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgIHBhdGNoLm9wdGlvbnMgPSBbXTtcbiAgICAgICAgICAgICAgICAgICAgICAgIH0gZWxzZSBpZiAoIXF1ZXN0aW9uLm9wdGlvbnMubGVuZ3RoKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgIHBhdGNoLm9wdGlvbnMgPSBbZW1wdHlPcHRpb24oKV07XG4gICAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgICAgICB1cGRhdGVRdWVzdGlvbihxdWVzdGlvbkluZGV4LCBwYXRjaCk7XG4gICAgICAgICAgICAgICAgICAgICAgfX1cbiAgICAgICAgICAgICAgICAgICAgLz5cbiAgICAgICAgICAgICAgICAgIDwvQm94PlxuICAgICAgICAgICAgICAgICAgPEJveCB3aWR0aD1cIjEwMHB4XCI+XG4gICAgICAgICAgICAgICAgICAgIDxMYWJlbCBzaXplPVwic21cIj7Yqtix2KrbjNioPC9MYWJlbD5cbiAgICAgICAgICAgICAgICAgICAgPElucHV0XG4gICAgICAgICAgICAgICAgICAgICAgdHlwZT1cIm51bWJlclwiXG4gICAgICAgICAgICAgICAgICAgICAgdmFsdWU9e3F1ZXN0aW9uLm9yZGVyfVxuICAgICAgICAgICAgICAgICAgICAgIG9uQ2hhbmdlPXsoZSkgPT5cbiAgICAgICAgICAgICAgICAgICAgICAgIHVwZGF0ZVF1ZXN0aW9uKHF1ZXN0aW9uSW5kZXgsIHsgb3JkZXI6IGUudGFyZ2V0LnZhbHVlIH0pXG4gICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICAvPlxuICAgICAgICAgICAgICAgICAgPC9Cb3g+XG4gICAgICAgICAgICAgICAgICA8Qm94IGRpc3BsYXk9XCJmbGV4XCIgYWxpZ25JdGVtcz1cImNlbnRlclwiIHB0PVwibGdcIj5cbiAgICAgICAgICAgICAgICAgICAgPENoZWNrQm94XG4gICAgICAgICAgICAgICAgICAgICAgY2hlY2tlZD17cXVlc3Rpb24ucmVxdWlyZWR9XG4gICAgICAgICAgICAgICAgICAgICAgb25DaGFuZ2U9eygpID0+XG4gICAgICAgICAgICAgICAgICAgICAgICB1cGRhdGVRdWVzdGlvbihxdWVzdGlvbkluZGV4LCB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgIHJlcXVpcmVkOiAhcXVlc3Rpb24ucmVxdWlyZWQsXG4gICAgICAgICAgICAgICAgICAgICAgICB9KVxuICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgLz5cbiAgICAgICAgICAgICAgICAgICAgPExhYmVsIG1sPVwic21cIiBzaXplPVwic21cIj5cbiAgICAgICAgICAgICAgICAgICAgICDYp9mE2LLYp9mF24xcbiAgICAgICAgICAgICAgICAgICAgPC9MYWJlbD5cbiAgICAgICAgICAgICAgICAgIDwvQm94PlxuICAgICAgICAgICAgICAgIDwvQm94PlxuXG4gICAgICAgICAgICAgICAge2lzQ2hvaWNlID8gKFxuICAgICAgICAgICAgICAgICAgPEJveCBtbD1cImRlZmF1bHRcIiBwbD1cImRlZmF1bHRcIiBib3JkZXJMZWZ0PVwiZGVmYXVsdFwiPlxuICAgICAgICAgICAgICAgICAgICA8TGFiZWwgc2l6ZT1cInNtXCIgbWI9XCJzbVwiPlxuICAgICAgICAgICAgICAgICAgICAgINqv2LLbjNmG2YfigIzZh9inXG4gICAgICAgICAgICAgICAgICAgIDwvTGFiZWw+XG4gICAgICAgICAgICAgICAgICAgIHtxdWVzdGlvbi5vcHRpb25zLm1hcCgob3B0aW9uLCBvcHRpb25JbmRleCkgPT4gKFxuICAgICAgICAgICAgICAgICAgICAgIDxCb3hcbiAgICAgICAgICAgICAgICAgICAgICAgIGtleT17YHEtJHtxdWVzdGlvbkluZGV4fS1vcHQtJHtvcHRpb25JbmRleH1gfVxuICAgICAgICAgICAgICAgICAgICAgICAgZmxleFxuICAgICAgICAgICAgICAgICAgICAgICAgZmxleERpcmVjdGlvbj1cInJvd1wiXG4gICAgICAgICAgICAgICAgICAgICAgICBmbGV4V3JhcD1cIndyYXBcIlxuICAgICAgICAgICAgICAgICAgICAgICAgbWI9XCJzbVwiXG4gICAgICAgICAgICAgICAgICAgICAgICBzdHlsZT17eyBnYXA6IDggfX1cbiAgICAgICAgICAgICAgICAgICAgICA+XG4gICAgICAgICAgICAgICAgICAgICAgICA8Qm94IGZsZXg9XCIxXCIgbWluV2lkdGg9XCIxNjBweFwiPlxuICAgICAgICAgICAgICAgICAgICAgICAgICA8SW5wdXRcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBwbGFjZWhvbGRlcj1cIti52YbZiNin2YYg2q/YstuM2YbZh1wiXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgdmFsdWU9e29wdGlvbi5sYWJlbH1cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBvbkNoYW5nZT17KGUpID0+XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICB1cGRhdGVPcHRpb24oXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIHF1ZXN0aW9uSW5kZXgsXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIG9wdGlvbkluZGV4LFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBcImxhYmVsXCIsXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIGUudGFyZ2V0LnZhbHVlLFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgKVxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgICAgICAgLz5cbiAgICAgICAgICAgICAgICAgICAgICAgIDwvQm94PlxuICAgICAgICAgICAgICAgICAgICAgICAgPEJveCBmbGV4PVwiMVwiIG1pbldpZHRoPVwiMTQwcHhcIj5cbiAgICAgICAgICAgICAgICAgICAgICAgICAgPElucHV0XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgcGxhY2Vob2xkZXI9XCJ2YWx1ZVwiXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgdmFsdWU9e29wdGlvbi52YWx1ZX1cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBvbkNoYW5nZT17KGUpID0+XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICB1cGRhdGVPcHRpb24oXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIHF1ZXN0aW9uSW5kZXgsXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIG9wdGlvbkluZGV4LFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBcInZhbHVlXCIsXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIGUudGFyZ2V0LnZhbHVlLFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgKVxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgICAgICAgLz5cbiAgICAgICAgICAgICAgICAgICAgICAgIDwvQm94PlxuICAgICAgICAgICAgICAgICAgICAgICAgPEJ1dHRvblxuICAgICAgICAgICAgICAgICAgICAgICAgICB0eXBlPVwiYnV0dG9uXCJcbiAgICAgICAgICAgICAgICAgICAgICAgICAgc2l6ZT1cImljb25cIlxuICAgICAgICAgICAgICAgICAgICAgICAgICB2YXJpYW50PVwidGV4dFwiXG4gICAgICAgICAgICAgICAgICAgICAgICAgIGNvbG9yPVwiZGFuZ2VyXCJcbiAgICAgICAgICAgICAgICAgICAgICAgICAgb25DbGljaz17KCkgPT5cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICByZW1vdmVPcHRpb24ocXVlc3Rpb25JbmRleCwgb3B0aW9uSW5kZXgpXG4gICAgICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgICAgID5cbiAgICAgICAgICAgICAgICAgICAgICAgICAgPEljb24gaWNvbj1cIlRyYXNoMlwiIC8+XG4gICAgICAgICAgICAgICAgICAgICAgICA8L0J1dHRvbj5cbiAgICAgICAgICAgICAgICAgICAgICA8L0JveD5cbiAgICAgICAgICAgICAgICAgICAgKSl9XG4gICAgICAgICAgICAgICAgICAgIDxCdXR0b25cbiAgICAgICAgICAgICAgICAgICAgICB0eXBlPVwiYnV0dG9uXCJcbiAgICAgICAgICAgICAgICAgICAgICBzaXplPVwic21cIlxuICAgICAgICAgICAgICAgICAgICAgIHZhcmlhbnQ9XCJ0ZXh0XCJcbiAgICAgICAgICAgICAgICAgICAgICBvbkNsaWNrPXsoKSA9PiBhZGRPcHRpb24ocXVlc3Rpb25JbmRleCl9XG4gICAgICAgICAgICAgICAgICAgID5cbiAgICAgICAgICAgICAgICAgICAgICA8SWNvbiBpY29uPVwiUGx1c1wiIC8+XG4gICAgICAgICAgICAgICAgICAgICAg2KfZgdiy2YjYr9mGINqv2LLbjNmG2YdcbiAgICAgICAgICAgICAgICAgICAgPC9CdXR0b24+XG4gICAgICAgICAgICAgICAgICA8L0JveD5cbiAgICAgICAgICAgICAgICApIDogbnVsbH1cblxuICAgICAgICAgICAgICAgIDxCb3ggbXQ9XCJkZWZhdWx0XCI+XG4gICAgICAgICAgICAgICAgICA8QnV0dG9uXG4gICAgICAgICAgICAgICAgICAgIHR5cGU9XCJidXR0b25cIlxuICAgICAgICAgICAgICAgICAgICBzaXplPVwic21cIlxuICAgICAgICAgICAgICAgICAgICB2YXJpYW50PVwidGV4dFwiXG4gICAgICAgICAgICAgICAgICAgIGNvbG9yPVwiZGFuZ2VyXCJcbiAgICAgICAgICAgICAgICAgICAgb25DbGljaz17KCkgPT4gaGFuZGxlUmVtb3ZlUXVlc3Rpb24ocXVlc3Rpb25JbmRleCl9XG4gICAgICAgICAgICAgICAgICA+XG4gICAgICAgICAgICAgICAgICAgIDxJY29uIGljb249XCJUcmFzaDJcIiAvPlxuICAgICAgICAgICAgICAgICAgICDYrdiw2YEg2LPZiNin2YRcbiAgICAgICAgICAgICAgICAgIDwvQnV0dG9uPlxuICAgICAgICAgICAgICAgIDwvQm94PlxuICAgICAgICAgICAgICA8L0JveD5cbiAgICAgICAgICAgICk7XG4gICAgICAgICAgfSlcbiAgICAgICAgKX1cblxuICAgICAgICA8QnV0dG9uIHR5cGU9XCJidXR0b25cIiB2YXJpYW50PVwib3V0bGluZWRcIiBvbkNsaWNrPXtoYW5kbGVBZGRRdWVzdGlvbn0+XG4gICAgICAgICAgPEljb24gaWNvbj1cIlBsdXNcIiAvPlxuICAgICAgICAgINin2YHYstmI2K/ZhiDYs9mI2KfZhFxuICAgICAgICA8L0J1dHRvbj5cbiAgICAgIDwvQm94PlxuXG4gICAgICA8Rm9ybU1lc3NhZ2U+e2Vycm9yPy5tZXNzYWdlfTwvRm9ybU1lc3NhZ2U+XG4gICAgPC9Gb3JtR3JvdXA+XG4gICk7XG59O1xuXG5leHBvcnQgZGVmYXVsdCBGb2xsb3dVcEZvcm1RdWVzdGlvbnNFZGl0b3I7XG4iLCJpbXBvcnQgUmVhY3QsIHsgdXNlQ2FsbGJhY2ssIHVzZVN0YXRlIH0gZnJvbSBcInJlYWN0XCI7XG5pbXBvcnQge1xuICBCb3gsXG4gIEJ1dHRvbixcbiAgQ2hlY2tCb3gsXG4gIEZvcm1Hcm91cCxcbiAgRm9ybU1lc3NhZ2UsXG4gIEljb24sXG4gIElucHV0LFxuICBMYWJlbCxcbiAgU2VsZWN0LFxuICBUZXh0LFxuICBUZXh0QXJlYSxcbn0gZnJvbSBcIkBhZG1pbmpzL2Rlc2lnbi1zeXN0ZW1cIjtcblxuY29uc3QgU1RBVFVTX09QVElPTlMgPSBbXG4gIHsgdmFsdWU6IFwiRFJBRlRcIiwgbGFiZWw6IFwi2b7bjNi04oCM2YbZiNuM2LNcIiB9LFxuICB7IHZhbHVlOiBcIlBVQkxJU0hFRFwiLCBsYWJlbDogXCLZhdmG2KrYtNixINi02K/Zh1wiIH0sXG4gIHsgdmFsdWU6IFwiQVJDSElWRURcIiwgbGFiZWw6IFwi2KLYsdi024zZiFwiIH0sXG5dO1xuXG5jb25zdCBlbXB0eVNlZ21lbnQgPSAob3JkZXIpID0+ICh7XG4gIGxhYmVsOiBg2KjYrti0ICR7b3JkZXJ9YCxcbiAgZGVzY3JpcHRpb246IFwiXCIsXG4gIGlzUmVxdWlyZWQ6IHRydWUsXG4gIGNvbnRlbnQ6IFwiXCIsXG4gIHRlbXBlcmF0dXJlOiAwLjcsXG59KTtcblxuY29uc3QgcGFyc2VFZGl0b3JKc29uID0gKHJhdykgPT4ge1xuICBpZiAoIXJhdykge1xuICAgIHJldHVybiB7IHN0YXR1czogXCJEUkFGVFwiLCBzZWdtZW50czogW2VtcHR5U2VnbWVudCgxKV0gfTtcbiAgfVxuICB0cnkge1xuICAgIGNvbnN0IHBhcnNlZCA9IEpTT04ucGFyc2UoU3RyaW5nKHJhdykpO1xuICAgIHJldHVybiB7XG4gICAgICBzdGF0dXM6IHBhcnNlZC5zdGF0dXMgfHwgXCJEUkFGVFwiLFxuICAgICAgc2VnbWVudHM6XG4gICAgICAgIEFycmF5LmlzQXJyYXkocGFyc2VkLnNlZ21lbnRzKSAmJiBwYXJzZWQuc2VnbWVudHMubGVuZ3RoXG4gICAgICAgICAgPyBwYXJzZWQuc2VnbWVudHNcbiAgICAgICAgICA6IFtlbXB0eVNlZ21lbnQoMSldLFxuICAgIH07XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiB7IHN0YXR1czogXCJEUkFGVFwiLCBzZWdtZW50czogW2VtcHR5U2VnbWVudCgxKV0gfTtcbiAgfVxufTtcblxuY29uc3QgUHJvbXB0RGVmaW5pdGlvbkVkaXRvciA9IChwcm9wcykgPT4ge1xuICBjb25zdCB7IHByb3BlcnR5LCByZWNvcmQsIG9uQ2hhbmdlIH0gPSBwcm9wcztcbiAgY29uc3QgcGF0aCA9IHByb3BlcnR5LnBhdGggfHwgcHJvcGVydHkucHJvcGVydHlQYXRoIHx8IFwicHJvbXB0RWRpdG9ySnNvblwiO1xuICBjb25zdCBlcnJvciA9IHJlY29yZD8uZXJyb3JzPy5bcGF0aF07XG5cbiAgY29uc3QgaW5pdGlhbCA9IHBhcnNlRWRpdG9ySnNvbihyZWNvcmQ/LnBhcmFtcz8uW3BhdGhdKTtcbiAgY29uc3QgW3N0YXR1cywgc2V0U3RhdHVzXSA9IHVzZVN0YXRlKGluaXRpYWwuc3RhdHVzKTtcbiAgY29uc3QgW3NlZ21lbnRzLCBzZXRTZWdtZW50c10gPSB1c2VTdGF0ZShpbml0aWFsLnNlZ21lbnRzKTtcblxuICBjb25zdCBwdXNoVG9Gb3JtID0gdXNlQ2FsbGJhY2soXG4gICAgKG5leHRTdGF0dXMsIG5leHRTZWdtZW50cykgPT4ge1xuICAgICAgc2V0U3RhdHVzKG5leHRTdGF0dXMpO1xuICAgICAgc2V0U2VnbWVudHMobmV4dFNlZ21lbnRzKTtcbiAgICAgIG9uQ2hhbmdlKFxuICAgICAgICBwYXRoLFxuICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgc3RhdHVzOiBuZXh0U3RhdHVzLFxuICAgICAgICAgIHNlZ21lbnRzOiBuZXh0U2VnbWVudHMsXG4gICAgICAgIH0pLFxuICAgICAgKTtcbiAgICB9LFxuICAgIFtvbkNoYW5nZSwgcGF0aF0sXG4gICk7XG5cbiAgY29uc3QgdXBkYXRlU2VnbWVudCA9IChpbmRleCwgcGF0Y2gpID0+IHtcbiAgICBjb25zdCBuZXh0ID0gc2VnbWVudHMubWFwKChzZWdtZW50LCBpKSA9PlxuICAgICAgaSA9PT0gaW5kZXggPyB7IC4uLnNlZ21lbnQsIC4uLnBhdGNoIH0gOiBzZWdtZW50LFxuICAgICk7XG4gICAgcHVzaFRvRm9ybShzdGF0dXMsIG5leHQpO1xuICB9O1xuXG4gIGNvbnN0IGFkZFNlZ21lbnQgPSAoKSA9PiB7XG4gICAgcHVzaFRvRm9ybShzdGF0dXMsIFsuLi5zZWdtZW50cywgZW1wdHlTZWdtZW50KHNlZ21lbnRzLmxlbmd0aCArIDEpXSk7XG4gIH07XG5cbiAgY29uc3QgcmVtb3ZlU2VnbWVudCA9IChpbmRleCkgPT4ge1xuICAgIGlmIChzZWdtZW50cy5sZW5ndGggPD0gMSkge1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICBwdXNoVG9Gb3JtKFxuICAgICAgc3RhdHVzLFxuICAgICAgc2VnbWVudHMuZmlsdGVyKChfLCBpKSA9PiBpICE9PSBpbmRleCksXG4gICAgKTtcbiAgfTtcblxuICBjb25zdCBzZWxlY3RlZFN0YXR1cyA9XG4gICAgU1RBVFVTX09QVElPTlMuZmluZCgob3B0aW9uKSA9PiBvcHRpb24udmFsdWUgPT09IHN0YXR1cykgPz9cbiAgICBTVEFUVVNfT1BUSU9OU1swXTtcblxuICByZXR1cm4gKFxuICAgIDxGb3JtR3JvdXAgZXJyb3I9e0Jvb2xlYW4oZXJyb3IpfT5cbiAgICAgIDxMYWJlbD7YqNiu2LTigIzZh9inINmIINmF2KrZhiDZvtix2KfZhdm+2Ko8L0xhYmVsPlxuICAgICAgPFRleHQgbWI9XCJkZWZhdWx0XCIgc2l6ZT1cInNtXCIgY29sb3I9XCJncmV5NjBcIj5cbiAgICAgICAg2KrYudiv2KfYryDYqNiu2LTigIzZh9inINix2Kcg2KjYpyDCq9in2YHYstmI2K/ZhiDYqNiu2LTCuyDZhdi02K7YtSDaqdmG24zYryDZiCDZhdiq2YYg2YfYsSDYqNiu2LQg2LHYpyDZiNin2LHYryDaqdmG24zYry5cbiAgICAgICAg2KrYsdiq24zYqCDYqNiu2LTigIzZh9inINmH2YXYp9mGINiq2LHYqtuM2Kgg2KfYs9iq2YHYp9iv2Ycg2K/YsSBBSSDYp9iz2KogKNio2K7YtCDbsdiMINuy2Iwg27PYjCDigKYpLlxuICAgICAgPC9UZXh0PlxuXG4gICAgICA8Qm94IG1iPVwibGdcIiB3aWR0aD1cIjI0MHB4XCI+XG4gICAgICAgIDxMYWJlbCBzaXplPVwic21cIj7ZiNi22LnbjNiqINmG2LPYrtmHPC9MYWJlbD5cbiAgICAgICAgPFNlbGVjdFxuICAgICAgICAgIHZhbHVlPXtzZWxlY3RlZFN0YXR1c31cbiAgICAgICAgICBvcHRpb25zPXtTVEFUVVNfT1BUSU9OU31cbiAgICAgICAgICBvbkNoYW5nZT17KHNlbGVjdGVkKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBuZXh0U3RhdHVzID0gc2VsZWN0ZWQ/LnZhbHVlID8/IFwiRFJBRlRcIjtcbiAgICAgICAgICAgIHB1c2hUb0Zvcm0obmV4dFN0YXR1cywgc2VnbWVudHMpO1xuICAgICAgICAgIH19XG4gICAgICAgIC8+XG4gICAgICA8L0JveD5cblxuICAgICAgPEJveCBib3JkZXI9XCJkZWZhdWx0XCIgYm9yZGVyUmFkaXVzPVwiZGVmYXVsdFwiIHA9XCJkZWZhdWx0XCI+XG4gICAgICAgIHtzZWdtZW50cy5tYXAoKHNlZ21lbnQsIGluZGV4KSA9PiAoXG4gICAgICAgICAgPEJveFxuICAgICAgICAgICAga2V5PXtgcHJvbXB0LXNlZ21lbnQtJHtpbmRleH1gfVxuICAgICAgICAgICAgbWI9XCJ4eGxcIlxuICAgICAgICAgICAgcGI9XCJ4eGxcIlxuICAgICAgICAgICAgYm9yZGVyQm90dG9tPVwiZGVmYXVsdFwiXG4gICAgICAgICAgPlxuICAgICAgICAgICAgPFRleHQgbWI9XCJkZWZhdWx0XCIgZm9udFdlaWdodD1cImJvbGRcIj5cbiAgICAgICAgICAgICAg2KjYrti0IHtpbmRleCArIDF9XG4gICAgICAgICAgICA8L1RleHQ+XG5cbiAgICAgICAgICAgIDxCb3ggbWI9XCJkZWZhdWx0XCI+XG4gICAgICAgICAgICAgIDxMYWJlbCBzaXplPVwic21cIj7YudmG2YjYp9mGINio2K7YtDwvTGFiZWw+XG4gICAgICAgICAgICAgIDxJbnB1dFxuICAgICAgICAgICAgICAgIHZhbHVlPXtzZWdtZW50LmxhYmVsID8/IFwiXCJ9XG4gICAgICAgICAgICAgICAgb25DaGFuZ2U9eyhlKSA9PlxuICAgICAgICAgICAgICAgICAgdXBkYXRlU2VnbWVudChpbmRleCwgeyBsYWJlbDogZS50YXJnZXQudmFsdWUgfSlcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIC8+XG4gICAgICAgICAgICA8L0JveD5cblxuICAgICAgICAgICAgPEJveCBtYj1cImRlZmF1bHRcIj5cbiAgICAgICAgICAgICAgPExhYmVsIHNpemU9XCJzbVwiPtiq2YjYttuM2K0gKNin2K7YqtuM2KfYsduMKTwvTGFiZWw+XG4gICAgICAgICAgICAgIDxJbnB1dFxuICAgICAgICAgICAgICAgIHZhbHVlPXtzZWdtZW50LmRlc2NyaXB0aW9uID8/IFwiXCJ9XG4gICAgICAgICAgICAgICAgb25DaGFuZ2U9eyhlKSA9PlxuICAgICAgICAgICAgICAgICAgdXBkYXRlU2VnbWVudChpbmRleCwgeyBkZXNjcmlwdGlvbjogZS50YXJnZXQudmFsdWUgfSlcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIC8+XG4gICAgICAgICAgICA8L0JveD5cblxuICAgICAgICAgICAgPEJveCBtYj1cImRlZmF1bHRcIiBkaXNwbGF5PVwiZmxleFwiIGFsaWduSXRlbXM9XCJjZW50ZXJcIj5cbiAgICAgICAgICAgICAgPENoZWNrQm94XG4gICAgICAgICAgICAgICAgY2hlY2tlZD17c2VnbWVudC5pc1JlcXVpcmVkICE9PSBmYWxzZX1cbiAgICAgICAgICAgICAgICBvbkNoYW5nZT17KCkgPT5cbiAgICAgICAgICAgICAgICAgIHVwZGF0ZVNlZ21lbnQoaW5kZXgsIHtcbiAgICAgICAgICAgICAgICAgICAgaXNSZXF1aXJlZDogc2VnbWVudC5pc1JlcXVpcmVkID09PSBmYWxzZSxcbiAgICAgICAgICAgICAgICAgIH0pXG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAvPlxuICAgICAgICAgICAgICA8TGFiZWwgbWw9XCJzbVwiIHNpemU9XCJzbVwiPlxuICAgICAgICAgICAgICAgINmF2K3YqtmI2KfbjCDYp9uM2YYg2KjYrti0INin2YTYstin2YXbjCDYp9iz2KpcbiAgICAgICAgICAgICAgPC9MYWJlbD5cbiAgICAgICAgICAgIDwvQm94PlxuXG4gICAgICAgICAgICA8Qm94IG1iPVwiZGVmYXVsdFwiIHdpZHRoPVwiMjQwcHhcIj5cbiAgICAgICAgICAgICAgPExhYmVsIHNpemU9XCJzbVwiPlRlbXBlcmF0dXJlIDwvTGFiZWw+XG4gICAgICAgICAgICAgIDxJbnB1dFxuICAgICAgICAgICAgICAgIHR5cGU9XCJudW1iZXJcIlxuICAgICAgICAgICAgICAgIG1pbj17MC4xfVxuICAgICAgICAgICAgICAgIG1heD17MX1cbiAgICAgICAgICAgICAgICBzdGVwPXswLjF9XG4gICAgICAgICAgICAgICAgdmFsdWU9e3NlZ21lbnQudGVtcGVyYXR1cmUgPz8gMC43fVxuICAgICAgICAgICAgICAgIG9uQ2hhbmdlPXsoZSkgPT5cbiAgICAgICAgICAgICAgICAgIHVwZGF0ZVNlZ21lbnQoaW5kZXgsIHtcbiAgICAgICAgICAgICAgICAgICAgdGVtcGVyYXR1cmU6IGUudGFyZ2V0LnZhbHVlLFxuICAgICAgICAgICAgICAgICAgfSlcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIC8+XG4gICAgICAgICAgICA8L0JveD5cblxuICAgICAgICAgICAgPEJveCBtYj1cImRlZmF1bHRcIj5cbiAgICAgICAgICAgICAgPExhYmVsIHNpemU9XCJzbVwiPtmF2KrZhiDZvtix2KfZhdm+2Ko8L0xhYmVsPlxuICAgICAgICAgICAgICA8VGV4dEFyZWFcbiAgICAgICAgICAgICAgICB2YWx1ZT17c2VnbWVudC5jb250ZW50ID8/IFwiXCJ9XG4gICAgICAgICAgICAgICAgb25DaGFuZ2U9eyhlKSA9PlxuICAgICAgICAgICAgICAgICAgdXBkYXRlU2VnbWVudChpbmRleCwgeyBjb250ZW50OiBlLnRhcmdldC52YWx1ZSB9KVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICByb3dzPXs4fVxuICAgICAgICAgICAgICAvPlxuICAgICAgICAgICAgPC9Cb3g+XG5cbiAgICAgICAgICAgIHtzZWdtZW50cy5sZW5ndGggPiAxID8gKFxuICAgICAgICAgICAgICA8QnV0dG9uXG4gICAgICAgICAgICAgICAgdHlwZT1cImJ1dHRvblwiXG4gICAgICAgICAgICAgICAgc2l6ZT1cInNtXCJcbiAgICAgICAgICAgICAgICB2YXJpYW50PVwidGV4dFwiXG4gICAgICAgICAgICAgICAgY29sb3I9XCJkYW5nZXJcIlxuICAgICAgICAgICAgICAgIG9uQ2xpY2s9eygpID0+IHJlbW92ZVNlZ21lbnQoaW5kZXgpfVxuICAgICAgICAgICAgICA+XG4gICAgICAgICAgICAgICAgPEljb24gaWNvbj1cIlRyYXNoMlwiIC8+XG4gICAgICAgICAgICAgICAg2K3YsNmBINio2K7YtFxuICAgICAgICAgICAgICA8L0J1dHRvbj5cbiAgICAgICAgICAgICkgOiBudWxsfVxuICAgICAgICAgIDwvQm94PlxuICAgICAgICApKX1cblxuICAgICAgICA8QnV0dG9uIHR5cGU9XCJidXR0b25cIiB2YXJpYW50PVwib3V0bGluZWRcIiBvbkNsaWNrPXthZGRTZWdtZW50fT5cbiAgICAgICAgICA8SWNvbiBpY29uPVwiUGx1c1wiIC8+XG4gICAgICAgICAg2KfZgdiy2YjYr9mGINio2K7YtFxuICAgICAgICA8L0J1dHRvbj5cbiAgICAgIDwvQm94PlxuXG4gICAgICA8Rm9ybU1lc3NhZ2U+e2Vycm9yPy5tZXNzYWdlfTwvRm9ybU1lc3NhZ2U+XG4gICAgPC9Gb3JtR3JvdXA+XG4gICk7XG59O1xuXG5leHBvcnQgZGVmYXVsdCBQcm9tcHREZWZpbml0aW9uRWRpdG9yO1xuIiwiaW1wb3J0IFJlYWN0LCB7IHVzZUVmZmVjdCwgdXNlTWVtbywgdXNlU3RhdGUgfSBmcm9tIFwicmVhY3RcIjtcbmltcG9ydCB7XG4gIEJveCxcbiAgQnV0dG9uLFxuICBGb3JtR3JvdXAsXG4gIElucHV0LFxuICBMYWJlbCxcbiAgTWVzc2FnZUJveCxcbiAgVGV4dCxcbn0gZnJvbSBcIkBhZG1pbmpzL2Rlc2lnbi1zeXN0ZW1cIjtcbmltcG9ydCB7IEFwaUNsaWVudCwgdXNlTm90aWNlIH0gZnJvbSBcImFkbWluanNcIjtcbmltcG9ydCB7IHVzZU5hdmlnYXRlIH0gZnJvbSBcInJlYWN0LXJvdXRlclwiO1xuXG5jb25zdCBhcGkgPSBuZXcgQXBpQ2xpZW50KCk7XG5cbmNvbnN0IHJlYWRUZW1wZXJhdHVyZU1hcCA9IChyZWNvcmQpID0+XG4gIHJlY29yZD8ucGFyYW1zPy5wcm9tcHRTdGVwVGVtcGVyYXR1cmVzID8/IHt9O1xuXG5jb25zdCBCdWxrU3RlcFRlbXBlcmF0dXJlQWN0aW9uID0gKHByb3BzKSA9PiB7XG4gIGNvbnN0IHsgYWN0aW9uLCByZXNvdXJjZSwgcmVjb3JkcyB9ID0gcHJvcHM7XG4gIGNvbnN0IGFkZE5vdGljZSA9IHVzZU5vdGljZSgpO1xuICBjb25zdCBuYXZpZ2F0ZSA9IHVzZU5hdmlnYXRlKCk7XG4gIGNvbnN0IFtzdGVwTnVtYmVyLCBzZXRTdGVwTnVtYmVyXSA9IHVzZVN0YXRlKFwiMVwiKTtcbiAgY29uc3QgW3RlbXBlcmF0dXJlLCBzZXRUZW1wZXJhdHVyZV0gPSB1c2VTdGF0ZShcIjAuN1wiKTtcbiAgY29uc3QgW3N1Ym1pdHRpbmcsIHNldFN1Ym1pdHRpbmddID0gdXNlU3RhdGUoZmFsc2UpO1xuICBjb25zdCBbZXJyb3IsIHNldEVycm9yXSA9IHVzZVN0YXRlKG51bGwpO1xuXG4gIGNvbnN0IHNlbGVjdGVkQ291bnQgPSByZWNvcmRzPy5sZW5ndGggPz8gMDtcblxuICBjb25zdCBtZXJnZWRUZW1wZXJhdHVyZU1hcCA9IHVzZU1lbW8oKCkgPT4ge1xuICAgIGlmICghcmVjb3Jkcz8ubGVuZ3RoKSB7XG4gICAgICByZXR1cm4ge307XG4gICAgfVxuXG4gICAgcmV0dXJuIHJlY29yZHMucmVkdWNlKChhY2MsIHJlY29yZCkgPT4ge1xuICAgICAgY29uc3QgbWFwID0gcmVhZFRlbXBlcmF0dXJlTWFwKHJlY29yZCk7XG4gICAgICBmb3IgKGNvbnN0IFtzdGVwLCB2YWx1ZV0gb2YgT2JqZWN0LmVudHJpZXMobWFwKSkge1xuICAgICAgICBjb25zdCBrZXkgPSBTdHJpbmcoc3RlcCk7XG4gICAgICAgIGlmIChhY2Nba2V5XSA9PT0gdW5kZWZpbmVkKSB7XG4gICAgICAgICAgYWNjW2tleV0gPSB2YWx1ZTtcbiAgICAgICAgfSBlbHNlIGlmIChhY2Nba2V5XSAhPT0gdmFsdWUpIHtcbiAgICAgICAgICBhY2Nba2V5XSA9IG51bGw7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICAgIHJldHVybiBhY2M7XG4gICAgfSwge30pO1xuICB9LCBbcmVjb3Jkc10pO1xuXG4gIHVzZUVmZmVjdCgoKSA9PiB7XG4gICAgY29uc3Qgc3RlcCA9IFN0cmluZyhwYXJzZUludChzdGVwTnVtYmVyLCAxMCkgfHwgMSk7XG4gICAgY29uc3QgY3VycmVudCA9IG1lcmdlZFRlbXBlcmF0dXJlTWFwW3N0ZXBdO1xuICAgIGlmIChjdXJyZW50ICE9IG51bGwgJiYgc2VsZWN0ZWRDb3VudCA+IDApIHtcbiAgICAgIHNldFRlbXBlcmF0dXJlKFN0cmluZyhjdXJyZW50KSk7XG4gICAgfVxuICB9LCBbbWVyZ2VkVGVtcGVyYXR1cmVNYXAsIHN0ZXBOdW1iZXIsIHNlbGVjdGVkQ291bnRdKTtcblxuICBjb25zdCBoYW5kbGVTdWJtaXQgPSBhc3luYyAoZXZlbnQpID0+IHtcbiAgICBldmVudC5wcmV2ZW50RGVmYXVsdCgpO1xuICAgIHNldFN1Ym1pdHRpbmcodHJ1ZSk7XG4gICAgc2V0RXJyb3IobnVsbCk7XG5cbiAgICBjb25zdCByZWNvcmRJZHMgPSAocmVjb3JkcyA/PyBbXSlcbiAgICAgIC5tYXAoKHJlY29yZCkgPT4gcmVjb3JkPy5pZCA/PyByZWNvcmQ/LnBhcmFtcz8uaWQpXG4gICAgICAuZmlsdGVyKEJvb2xlYW4pO1xuXG4gICAgaWYgKCFyZWNvcmRJZHMubGVuZ3RoKSB7XG4gICAgICBzZXRFcnJvcihcItmH24zahiDYqtit2YTbjNmE24wg2KfZhtiq2K7Yp9ioINmG2LTYr9mHINin2LPYqi5cIik7XG4gICAgICBzZXRTdWJtaXR0aW5nKGZhbHNlKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICBjb25zdCBmb3JtQm9keSA9IG5ldyBVUkxTZWFyY2hQYXJhbXMoKTtcbiAgICBmb3JtQm9keS5zZXQoXCJzdGVwTnVtYmVyXCIsIFN0cmluZyhzdGVwTnVtYmVyKSk7XG4gICAgZm9ybUJvZHkuc2V0KFwidGVtcGVyYXR1cmVcIiwgU3RyaW5nKHRlbXBlcmF0dXJlKSk7XG5cbiAgICB0cnkge1xuICAgICAgY29uc3QgcmVzcG9uc2UgPSBhd2FpdCBhcGkuYnVsa0FjdGlvbih7XG4gICAgICAgIHJlc291cmNlSWQ6IHJlc291cmNlLmlkLFxuICAgICAgICBhY3Rpb25OYW1lOiBhY3Rpb24ubmFtZSxcbiAgICAgICAgcmVjb3JkSWRzLFxuICAgICAgICBwYXJhbXM6IHtcbiAgICAgICAgICBzdGVwTnVtYmVyOiBTdHJpbmcoc3RlcE51bWJlciksXG4gICAgICAgICAgdGVtcGVyYXR1cmU6IFN0cmluZyh0ZW1wZXJhdHVyZSksXG4gICAgICAgIH0sXG4gICAgICAgIGRhdGE6IGZvcm1Cb2R5LFxuICAgICAgfSk7XG5cbiAgICAgIGNvbnN0IHsgbm90aWNlLCByZWRpcmVjdFVybCB9ID0gcmVzcG9uc2UuZGF0YSA/PyB7fTtcblxuICAgICAgaWYgKG5vdGljZSkge1xuICAgICAgICBhZGROb3RpY2Uobm90aWNlKTtcbiAgICAgIH1cblxuICAgICAgaWYgKHJlZGlyZWN0VXJsKSB7XG4gICAgICAgIG5hdmlnYXRlKHJlZGlyZWN0VXJsKTtcbiAgICAgIH1cbiAgICB9IGNhdGNoIChlcnIpIHtcbiAgICAgIGNvbnNvbGUuZXJyb3IoXCJbQnVsa1N0ZXBUZW1wZXJhdHVyZUFjdGlvbl1cIiwgZXJyKTtcbiAgICAgIHNldEVycm9yKFwi2K7Yt9inINiv2LEg2KfYudmF2KfZhCB0ZW1wZXJhdHVyZS4g2K/ZiNio2KfYsdmHINiq2YTYp9i0INqp2YbbjNivLlwiKTtcbiAgICAgIGFkZE5vdGljZSh7XG4gICAgICAgIG1lc3NhZ2U6IFwi2K7Yt9inINiv2LEg2KfYudmF2KfZhCB0ZW1wZXJhdHVyZVwiLFxuICAgICAgICB0eXBlOiBcImVycm9yXCIsXG4gICAgICB9KTtcbiAgICB9IGZpbmFsbHkge1xuICAgICAgc2V0U3VibWl0dGluZyhmYWxzZSk7XG4gICAgfVxuICB9O1xuXG4gIGNvbnN0IHN0ZXBIaW50ID1cbiAgICBzZWxlY3RlZENvdW50ID09PSAxICYmIG1lcmdlZFRlbXBlcmF0dXJlTWFwW1N0cmluZyhzdGVwTnVtYmVyKV0gIT0gbnVsbFxuICAgICAgPyBg2YXZgtiv2KfYsSDZgdi52YTbjCDYqNiu2LQgJHtzdGVwTnVtYmVyfSDYr9ixINm+2LHYp9mF2b7YqjogJHttZXJnZWRUZW1wZXJhdHVyZU1hcFtTdHJpbmcoc3RlcE51bWJlcildfWBcbiAgICAgIDogc2VsZWN0ZWRDb3VudCA+IDEgJiZcbiAgICAgICAgICBtZXJnZWRUZW1wZXJhdHVyZU1hcFtTdHJpbmcoc3RlcE51bWJlcildID09PSBudWxsXG4gICAgICAgID8gXCLYqtit2YTbjNmE4oCM2YfYp9uMINin2YbYqtiu2KfYqOKAjNi02K/ZhyDYqNix2KfbjCDYp9uM2YYg2KjYrti0IHRlbXBlcmF0dXJlINmF2KrZgdin2YjYqiDYr9in2LHZhtivLlwiXG4gICAgICAgIDogbnVsbDtcblxuICByZXR1cm4gKFxuICAgIDxCb3ggdmFyaWFudD1cIndoaXRlXCIgcD1cInh4bFwiPlxuICAgICAgPFRleHQgbWI9XCJsZ1wiIGZvbnRXZWlnaHQ9XCJib2xkXCI+XG4gICAgICAgINiq2YbYuNuM2YUgdGVtcGVyYXR1cmUg2KjYrti0INm+2LHYp9mF2b7YqiAo2q/YsdmI2YfbjClcbiAgICAgIDwvVGV4dD5cbiAgICAgIDxUZXh0IG1iPVwieGxcIiBzaXplPVwic21cIiBjb2xvcj1cImdyZXk2MFwiPlxuICAgICAgICB7c2VsZWN0ZWRDb3VudH0g2KrYrdmE24zZhCDYp9mG2KrYrtin2Kgg2LTYr9mHLiDZvtizINin2LIg2KfYudmF2KfZhNiMINiv2LEgwqvYqti52LHbjNmBINm+2LHYp9mF2b7YqsK7INmH2YXYp9mGXG4gICAgICAgINio2K7YtCDYqNmH4oCM2LHZiNiyINmF24zigIzYtNmI2K8uXG4gICAgICA8L1RleHQ+XG5cbiAgICAgIHtlcnJvciA/IChcbiAgICAgICAgPE1lc3NhZ2VCb3ggbWI9XCJsZ1wiIHZhcmlhbnQ9XCJkYW5nZXJcIiBtZXNzYWdlPXtlcnJvcn0gLz5cbiAgICAgICkgOiBudWxsfVxuXG4gICAgICB7c3RlcEhpbnQgPyAoXG4gICAgICAgIDxNZXNzYWdlQm94IG1iPVwibGdcIiB2YXJpYW50PVwiaW5mb1wiIG1lc3NhZ2U9e3N0ZXBIaW50fSAvPlxuICAgICAgKSA6IG51bGx9XG5cbiAgICAgIDxmb3JtIG9uU3VibWl0PXtoYW5kbGVTdWJtaXR9PlxuICAgICAgICA8Rm9ybUdyb3VwPlxuICAgICAgICAgIDxMYWJlbCByZXF1aXJlZD7YtNmF2KfYsdmHINio2K7YtCAo27HYjCDbstiMINuz2Iwg4oCmKTwvTGFiZWw+XG4gICAgICAgICAgPElucHV0XG4gICAgICAgICAgICB0eXBlPVwibnVtYmVyXCJcbiAgICAgICAgICAgIG1pbj17MX1cbiAgICAgICAgICAgIHN0ZXA9ezF9XG4gICAgICAgICAgICB2YWx1ZT17c3RlcE51bWJlcn1cbiAgICAgICAgICAgIG9uQ2hhbmdlPXsoZSkgPT4gc2V0U3RlcE51bWJlcihlLnRhcmdldC52YWx1ZSl9XG4gICAgICAgICAgICByZXF1aXJlZFxuICAgICAgICAgIC8+XG4gICAgICAgIDwvRm9ybUdyb3VwPlxuXG4gICAgICAgIDxGb3JtR3JvdXA+XG4gICAgICAgICAgPExhYmVsIHJlcXVpcmVkPlRlbXBlcmF0dXJlICjbsC7bsSDYqtinINuxKTwvTGFiZWw+XG4gICAgICAgICAgPElucHV0XG4gICAgICAgICAgICB0eXBlPVwibnVtYmVyXCJcbiAgICAgICAgICAgIG1pbj17MC4xfVxuICAgICAgICAgICAgbWF4PXsxfVxuICAgICAgICAgICAgc3RlcD17MC4xfVxuICAgICAgICAgICAgdmFsdWU9e3RlbXBlcmF0dXJlfVxuICAgICAgICAgICAgb25DaGFuZ2U9eyhlKSA9PiBzZXRUZW1wZXJhdHVyZShlLnRhcmdldC52YWx1ZSl9XG4gICAgICAgICAgICByZXF1aXJlZFxuICAgICAgICAgIC8+XG4gICAgICAgIDwvRm9ybUdyb3VwPlxuXG4gICAgICAgIDxCdXR0b24gdHlwZT1cInN1Ym1pdFwiIHZhcmlhbnQ9XCJwcmltYXJ5XCIgZGlzYWJsZWQ9e3N1Ym1pdHRpbmd9PlxuICAgICAgICAgIHtzdWJtaXR0aW5nID8gXCLYr9ixINit2KfZhCDYp9i52YXYp9mE4oCmXCIgOiBcItin2LnZhdin2YQg2KjYsdin24wg2KrYrdmE24zZhOKAjNmH2KfbjCDYp9mG2KrYrtin2KjigIzYtNiv2YdcIn1cbiAgICAgICAgPC9CdXR0b24+XG4gICAgICA8L2Zvcm0+XG4gICAgPC9Cb3g+XG4gICk7XG59O1xuXG5leHBvcnQgZGVmYXVsdCBCdWxrU3RlcFRlbXBlcmF0dXJlQWN0aW9uO1xuIiwiaW1wb3J0IHsgRHJvcFpvbmUsIERyb3Bab25lSXRlbSwgRm9ybUdyb3VwLCBMYWJlbCB9IGZyb20gJ0BhZG1pbmpzL2Rlc2lnbi1zeXN0ZW0nO1xuaW1wb3J0IHsgZmxhdCwgdXNlVHJhbnNsYXRpb24gfSBmcm9tICdhZG1pbmpzJztcbmltcG9ydCBSZWFjdCwgeyB1c2VFZmZlY3QsIHVzZVN0YXRlIH0gZnJvbSAncmVhY3QnO1xuY29uc3QgRWRpdCA9ICh7IHByb3BlcnR5LCByZWNvcmQsIG9uQ2hhbmdlIH0pID0+IHtcbiAgICBjb25zdCB7IHRyYW5zbGF0ZVByb3BlcnR5IH0gPSB1c2VUcmFuc2xhdGlvbigpO1xuICAgIGNvbnN0IHsgcGFyYW1zIH0gPSByZWNvcmQ7XG4gICAgY29uc3QgeyBjdXN0b20gfSA9IHByb3BlcnR5O1xuICAgIGNvbnN0IHBhdGggPSBmbGF0LmdldChwYXJhbXMsIGN1c3RvbS5maWxlUGF0aFByb3BlcnR5KTtcbiAgICBjb25zdCBrZXkgPSBmbGF0LmdldChwYXJhbXMsIGN1c3RvbS5rZXlQcm9wZXJ0eSk7XG4gICAgY29uc3QgZmlsZSA9IGZsYXQuZ2V0KHBhcmFtcywgY3VzdG9tLmZpbGVQcm9wZXJ0eSk7XG4gICAgY29uc3QgW29yaWdpbmFsS2V5LCBzZXRPcmlnaW5hbEtleV0gPSB1c2VTdGF0ZShrZXkpO1xuICAgIGNvbnN0IFtmaWxlc1RvVXBsb2FkLCBzZXRGaWxlc1RvVXBsb2FkXSA9IHVzZVN0YXRlKFtdKTtcbiAgICB1c2VFZmZlY3QoKCkgPT4ge1xuICAgICAgICAvLyBpdCBtZWFucyBtZWFucyB0aGF0IHNvbWVvbmUgaGl0IHNhdmUgYW5kIG5ldyBmaWxlIGhhcyBiZWVuIHVwbG9hZGVkXG4gICAgICAgIC8vIGluIHRoaXMgY2FzZSBmbGllc1RvVXBsb2FkIHNob3VsZCBiZSBjbGVhcmVkLlxuICAgICAgICAvLyBUaGlzIGhhcHBlbnMgd2hlbiB1c2VyIHR1cm5zIG9mZiByZWRpcmVjdCBhZnRlciBuZXcvZWRpdFxuICAgICAgICBpZiAoKHR5cGVvZiBrZXkgPT09ICdzdHJpbmcnICYmIGtleSAhPT0gb3JpZ2luYWxLZXkpXG4gICAgICAgICAgICB8fCAodHlwZW9mIGtleSAhPT0gJ3N0cmluZycgJiYgIW9yaWdpbmFsS2V5KVxuICAgICAgICAgICAgfHwgKHR5cGVvZiBrZXkgIT09ICdzdHJpbmcnICYmIEFycmF5LmlzQXJyYXkoa2V5KSAmJiBrZXkubGVuZ3RoICE9PSBvcmlnaW5hbEtleS5sZW5ndGgpKSB7XG4gICAgICAgICAgICBzZXRPcmlnaW5hbEtleShrZXkpO1xuICAgICAgICAgICAgc2V0RmlsZXNUb1VwbG9hZChbXSk7XG4gICAgICAgIH1cbiAgICB9LCBba2V5LCBvcmlnaW5hbEtleV0pO1xuICAgIGNvbnN0IG9uVXBsb2FkID0gKGZpbGVzKSA9PiB7XG4gICAgICAgIHNldEZpbGVzVG9VcGxvYWQoZmlsZXMpO1xuICAgICAgICBvbkNoYW5nZShjdXN0b20uZmlsZVByb3BlcnR5LCBmaWxlcyk7XG4gICAgfTtcbiAgICBjb25zdCBoYW5kbGVSZW1vdmUgPSAoKSA9PiB7XG4gICAgICAgIG9uQ2hhbmdlKGN1c3RvbS5maWxlUHJvcGVydHksIG51bGwpO1xuICAgIH07XG4gICAgY29uc3QgaGFuZGxlTXVsdGlSZW1vdmUgPSAoc2luZ2xlS2V5KSA9PiB7XG4gICAgICAgIGNvbnN0IGluZGV4ID0gKGZsYXQuZ2V0KHJlY29yZC5wYXJhbXMsIGN1c3RvbS5rZXlQcm9wZXJ0eSkgfHwgW10pLmluZGV4T2Yoc2luZ2xlS2V5KTtcbiAgICAgICAgY29uc3QgZmlsZXNUb0RlbGV0ZSA9IGZsYXQuZ2V0KHJlY29yZC5wYXJhbXMsIGN1c3RvbS5maWxlc1RvRGVsZXRlUHJvcGVydHkpIHx8IFtdO1xuICAgICAgICBpZiAocGF0aCAmJiBwYXRoLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGNvbnN0IG5ld1BhdGggPSBwYXRoLm1hcCgoY3VycmVudFBhdGgsIGkpID0+IChpICE9PSBpbmRleCA/IGN1cnJlbnRQYXRoIDogbnVsbCkpO1xuICAgICAgICAgICAgbGV0IG5ld1BhcmFtcyA9IGZsYXQuc2V0KHJlY29yZC5wYXJhbXMsIGN1c3RvbS5maWxlc1RvRGVsZXRlUHJvcGVydHksIFsuLi5maWxlc1RvRGVsZXRlLCBpbmRleF0pO1xuICAgICAgICAgICAgbmV3UGFyYW1zID0gZmxhdC5zZXQobmV3UGFyYW1zLCBjdXN0b20uZmlsZVBhdGhQcm9wZXJ0eSwgbmV3UGF0aCk7XG4gICAgICAgICAgICBvbkNoYW5nZSh7XG4gICAgICAgICAgICAgICAgLi4ucmVjb3JkLFxuICAgICAgICAgICAgICAgIHBhcmFtczogbmV3UGFyYW1zLFxuICAgICAgICAgICAgfSk7XG4gICAgICAgIH1cbiAgICAgICAgZWxzZSB7XG4gICAgICAgICAgICAvLyBlc2xpbnQtZGlzYWJsZS1uZXh0LWxpbmUgbm8tY29uc29sZVxuICAgICAgICAgICAgY29uc29sZS5sb2coJ1lvdSBjYW5ub3QgcmVtb3ZlIGZpbGUgd2hlbiB0aGVyZSBhcmUgbm8gdXBsb2FkZWQgZmlsZXMgeWV0Jyk7XG4gICAgICAgIH1cbiAgICB9O1xuICAgIHJldHVybiAoUmVhY3QuY3JlYXRlRWxlbWVudChGb3JtR3JvdXAsIG51bGwsXG4gICAgICAgIFJlYWN0LmNyZWF0ZUVsZW1lbnQoTGFiZWwsIG51bGwsIHRyYW5zbGF0ZVByb3BlcnR5KHByb3BlcnR5LmxhYmVsLCBwcm9wZXJ0eS5yZXNvdXJjZUlkKSksXG4gICAgICAgIFJlYWN0LmNyZWF0ZUVsZW1lbnQoRHJvcFpvbmUsIHsgb25DaGFuZ2U6IG9uVXBsb2FkLCBtdWx0aXBsZTogY3VzdG9tLm11bHRpcGxlLCB2YWxpZGF0ZToge1xuICAgICAgICAgICAgICAgIG1pbWVUeXBlczogY3VzdG9tLm1pbWVUeXBlcyxcbiAgICAgICAgICAgICAgICBtYXhTaXplOiBjdXN0b20ubWF4U2l6ZSxcbiAgICAgICAgICAgIH0sIGZpbGVzOiBmaWxlc1RvVXBsb2FkIH0pLFxuICAgICAgICAhY3VzdG9tLm11bHRpcGxlICYmIGtleSAmJiBwYXRoICYmICFmaWxlc1RvVXBsb2FkLmxlbmd0aCAmJiBmaWxlICE9PSBudWxsICYmIChSZWFjdC5jcmVhdGVFbGVtZW50KERyb3Bab25lSXRlbSwgeyBmaWxlbmFtZToga2V5LCBzcmM6IHBhdGgsIG9uUmVtb3ZlOiBoYW5kbGVSZW1vdmUgfSkpLFxuICAgICAgICBjdXN0b20ubXVsdGlwbGUgJiYga2V5ICYmIGtleS5sZW5ndGggJiYgcGF0aCA/IChSZWFjdC5jcmVhdGVFbGVtZW50KFJlYWN0LkZyYWdtZW50LCBudWxsLCBrZXkubWFwKChzaW5nbGVLZXksIGluZGV4KSA9PiB7XG4gICAgICAgICAgICAvLyB3aGVuIHdlIHJlbW92ZSBpdGVtcyB3ZSBzZXQgb25seSBwYXRoIGluZGV4IHRvIG51bGxzLlxuICAgICAgICAgICAgLy8ga2V5IGlzIHN0aWxsIHRoZXJlLiBUaGlzIGlzIGJlY2F1c2VcbiAgICAgICAgICAgIC8vIHdlIGhhdmUgdG8gbWFpbnRhaW4gYWxsIHRoZSBpbmRleGVzLiBTbyBoZXJlIHdlIHNpbXBseSBmaWx0ZXIgb3V0IGVsZW1lbnRzIHdoaWNoXG4gICAgICAgICAgICAvLyB3ZXJlIHJlbW92ZWQgYW5kIGRpc3BsYXkgb25seSB3aGF0IHdhcyBsZWZ0XG4gICAgICAgICAgICBjb25zdCBjdXJyZW50UGF0aCA9IHBhdGhbaW5kZXhdO1xuICAgICAgICAgICAgcmV0dXJuIGN1cnJlbnRQYXRoID8gKFJlYWN0LmNyZWF0ZUVsZW1lbnQoRHJvcFpvbmVJdGVtLCB7IGtleTogc2luZ2xlS2V5LCBmaWxlbmFtZTogc2luZ2xlS2V5LCBzcmM6IHBhdGhbaW5kZXhdLCBvblJlbW92ZTogKCkgPT4gaGFuZGxlTXVsdGlSZW1vdmUoc2luZ2xlS2V5KSB9KSkgOiAnJztcbiAgICAgICAgfSkpKSA6ICcnKSk7XG59O1xuZXhwb3J0IGRlZmF1bHQgRWRpdDtcbiIsImV4cG9ydCBjb25zdCBBdWRpb01pbWVUeXBlcyA9IFtcbiAgICAnYXVkaW8vYWFjJyxcbiAgICAnYXVkaW8vbWlkaScsXG4gICAgJ2F1ZGlvL3gtbWlkaScsXG4gICAgJ2F1ZGlvL21wZWcnLFxuICAgICdhdWRpby9vZ2cnLFxuICAgICdhcHBsaWNhdGlvbi9vZ2cnLFxuICAgICdhdWRpby9vcHVzJyxcbiAgICAnYXVkaW8vd2F2JyxcbiAgICAnYXVkaW8vd2VibScsXG4gICAgJ2F1ZGlvLzNncHAyJyxcbl07XG5leHBvcnQgY29uc3QgVmlkZW9NaW1lVHlwZXMgPSBbXG4gICAgJ3ZpZGVvL3gtbXN2aWRlbycsXG4gICAgJ3ZpZGVvL21wZWcnLFxuICAgICd2aWRlby9vZ2cnLFxuICAgICd2aWRlby9tcDJ0JyxcbiAgICAndmlkZW8vd2VibScsXG4gICAgJ3ZpZGVvLzNncHAnLFxuICAgICd2aWRlby8zZ3BwMicsXG5dO1xuZXhwb3J0IGNvbnN0IEltYWdlTWltZVR5cGVzID0gW1xuICAgICdpbWFnZS9ibXAnLFxuICAgICdpbWFnZS9naWYnLFxuICAgICdpbWFnZS9qcGVnJyxcbiAgICAnaW1hZ2UvcG5nJyxcbiAgICAnaW1hZ2Uvc3ZnK3htbCcsXG4gICAgJ2ltYWdlL3ZuZC5taWNyb3NvZnQuaWNvbicsXG4gICAgJ2ltYWdlL3RpZmYnLFxuICAgICdpbWFnZS93ZWJwJyxcbl07XG5leHBvcnQgY29uc3QgQ29tcHJlc3NlZE1pbWVUeXBlcyA9IFtcbiAgICAnYXBwbGljYXRpb24veC1iemlwJyxcbiAgICAnYXBwbGljYXRpb24veC1iemlwMicsXG4gICAgJ2FwcGxpY2F0aW9uL2d6aXAnLFxuICAgICdhcHBsaWNhdGlvbi9qYXZhLWFyY2hpdmUnLFxuICAgICdhcHBsaWNhdGlvbi94LXRhcicsXG4gICAgJ2FwcGxpY2F0aW9uL3ppcCcsXG4gICAgJ2FwcGxpY2F0aW9uL3gtN3otY29tcHJlc3NlZCcsXG5dO1xuZXhwb3J0IGNvbnN0IERvY3VtZW50TWltZVR5cGVzID0gW1xuICAgICdhcHBsaWNhdGlvbi94LWFiaXdvcmQnLFxuICAgICdhcHBsaWNhdGlvbi94LWZyZWVhcmMnLFxuICAgICdhcHBsaWNhdGlvbi92bmQuYW1hem9uLmVib29rJyxcbiAgICAnYXBwbGljYXRpb24vbXN3b3JkJyxcbiAgICAnYXBwbGljYXRpb24vdm5kLm9wZW54bWxmb3JtYXRzLW9mZmljZWRvY3VtZW50LndvcmRwcm9jZXNzaW5nbWwuZG9jdW1lbnQnLFxuICAgICdhcHBsaWNhdGlvbi92bmQubXMtZm9udG9iamVjdCcsXG4gICAgJ2FwcGxpY2F0aW9uL3ZuZC5vYXNpcy5vcGVuZG9jdW1lbnQucHJlc2VudGF0aW9uJyxcbiAgICAnYXBwbGljYXRpb24vdm5kLm9hc2lzLm9wZW5kb2N1bWVudC5zcHJlYWRzaGVldCcsXG4gICAgJ2FwcGxpY2F0aW9uL3ZuZC5vYXNpcy5vcGVuZG9jdW1lbnQudGV4dCcsXG4gICAgJ2FwcGxpY2F0aW9uL3ZuZC5tcy1wb3dlcnBvaW50JyxcbiAgICAnYXBwbGljYXRpb24vdm5kLm9wZW54bWxmb3JtYXRzLW9mZmljZWRvY3VtZW50LnByZXNlbnRhdGlvbm1sLnByZXNlbnRhdGlvbicsXG4gICAgJ2FwcGxpY2F0aW9uL3ZuZC5yYXInLFxuICAgICdhcHBsaWNhdGlvbi9ydGYnLFxuICAgICdhcHBsaWNhdGlvbi92bmQubXMtZXhjZWwnLFxuICAgICdhcHBsaWNhdGlvbi92bmQub3BlbnhtbGZvcm1hdHMtb2ZmaWNlZG9jdW1lbnQuc3ByZWFkc2hlZXRtbC5zaGVldCcsXG5dO1xuZXhwb3J0IGNvbnN0IFRleHRNaW1lVHlwZXMgPSBbXG4gICAgJ3RleHQvY3NzJyxcbiAgICAndGV4dC9jc3YnLFxuICAgICd0ZXh0L2h0bWwnLFxuICAgICd0ZXh0L2NhbGVuZGFyJyxcbiAgICAndGV4dC9qYXZhc2NyaXB0JyxcbiAgICAnYXBwbGljYXRpb24vanNvbicsXG4gICAgJ2FwcGxpY2F0aW9uL2xkK2pzb24nLFxuICAgICd0ZXh0L2phdmFzY3JpcHQnLFxuICAgICd0ZXh0L3BsYWluJyxcbiAgICAnYXBwbGljYXRpb24veGh0bWwreG1sJyxcbiAgICAnYXBwbGljYXRpb24veG1sJyxcbiAgICAndGV4dC94bWwnLFxuXTtcbmV4cG9ydCBjb25zdCBCaW5hcnlEb2NzTWltZVR5cGVzID0gW1xuICAgICdhcHBsaWNhdGlvbi9lcHViK3ppcCcsXG4gICAgJ2FwcGxpY2F0aW9uL3BkZicsXG5dO1xuZXhwb3J0IGNvbnN0IEZvbnRNaW1lVHlwZXMgPSBbXG4gICAgJ2ZvbnQvb3RmJyxcbiAgICAnZm9udC90dGYnLFxuICAgICdmb250L3dvZmYnLFxuICAgICdmb250L3dvZmYyJyxcbl07XG5leHBvcnQgY29uc3QgT3RoZXJNaW1lVHlwZXMgPSBbXG4gICAgJ2FwcGxpY2F0aW9uL29jdGV0LXN0cmVhbScsXG4gICAgJ2FwcGxpY2F0aW9uL3gtY3NoJyxcbiAgICAnYXBwbGljYXRpb24vdm5kLmFwcGxlLmluc3RhbGxlcit4bWwnLFxuICAgICdhcHBsaWNhdGlvbi94LWh0dHBkLXBocCcsXG4gICAgJ2FwcGxpY2F0aW9uL3gtc2gnLFxuICAgICdhcHBsaWNhdGlvbi94LXNob2Nrd2F2ZS1mbGFzaCcsXG4gICAgJ3ZuZC52aXNpbycsXG4gICAgJ2FwcGxpY2F0aW9uL3ZuZC5tb3ppbGxhLnh1bCt4bWwnLFxuXTtcbmV4cG9ydCBjb25zdCBNaW1lVHlwZXMgPSBbXG4gICAgLi4uQXVkaW9NaW1lVHlwZXMsXG4gICAgLi4uVmlkZW9NaW1lVHlwZXMsXG4gICAgLi4uSW1hZ2VNaW1lVHlwZXMsXG4gICAgLi4uQ29tcHJlc3NlZE1pbWVUeXBlcyxcbiAgICAuLi5Eb2N1bWVudE1pbWVUeXBlcyxcbiAgICAuLi5UZXh0TWltZVR5cGVzLFxuICAgIC4uLkJpbmFyeURvY3NNaW1lVHlwZXMsXG4gICAgLi4uT3RoZXJNaW1lVHlwZXMsXG4gICAgLi4uRm9udE1pbWVUeXBlcyxcbiAgICAuLi5PdGhlck1pbWVUeXBlcyxcbl07XG4iLCIvLyBlc2xpbnQtZGlzYWJsZS1uZXh0LWxpbmUgaW1wb3J0L25vLWV4dHJhbmVvdXMtZGVwZW5kZW5jaWVzXG5pbXBvcnQgeyBCb3gsIEJ1dHRvbiwgSWNvbiB9IGZyb20gJ0BhZG1pbmpzL2Rlc2lnbi1zeXN0ZW0nO1xuaW1wb3J0IHsgZmxhdCB9IGZyb20gJ2FkbWluanMnO1xuaW1wb3J0IFJlYWN0IGZyb20gJ3JlYWN0JztcbmltcG9ydCB7IEF1ZGlvTWltZVR5cGVzLCBJbWFnZU1pbWVUeXBlcyB9IGZyb20gJy4uL3R5cGVzL21pbWUtdHlwZXMudHlwZS5qcyc7XG5jb25zdCBTaW5nbGVGaWxlID0gKHByb3BzKSA9PiB7XG4gICAgY29uc3QgeyBuYW1lLCBwYXRoLCBtaW1lVHlwZSwgd2lkdGggfSA9IHByb3BzO1xuICAgIGlmIChwYXRoICYmIHBhdGgubGVuZ3RoKSB7XG4gICAgICAgIGlmIChtaW1lVHlwZSAmJiBJbWFnZU1pbWVUeXBlcy5pbmNsdWRlcyhtaW1lVHlwZSkpIHtcbiAgICAgICAgICAgIHJldHVybiAoUmVhY3QuY3JlYXRlRWxlbWVudChcImltZ1wiLCB7IHNyYzogcGF0aCwgc3R5bGU6IHsgbWF4SGVpZ2h0OiB3aWR0aCwgbWF4V2lkdGg6IHdpZHRoIH0sIGFsdDogbmFtZSB9KSk7XG4gICAgICAgIH1cbiAgICAgICAgaWYgKG1pbWVUeXBlICYmIEF1ZGlvTWltZVR5cGVzLmluY2x1ZGVzKG1pbWVUeXBlKSkge1xuICAgICAgICAgICAgcmV0dXJuIChSZWFjdC5jcmVhdGVFbGVtZW50KFwiYXVkaW9cIiwgeyBjb250cm9sczogdHJ1ZSwgc3JjOiBwYXRoIH0sXG4gICAgICAgICAgICAgICAgXCJZb3VyIGJyb3dzZXIgZG9lcyBub3Qgc3VwcG9ydCB0aGVcIixcbiAgICAgICAgICAgICAgICBSZWFjdC5jcmVhdGVFbGVtZW50KFwiY29kZVwiLCBudWxsLCBcImF1ZGlvXCIpLFxuICAgICAgICAgICAgICAgIFJlYWN0LmNyZWF0ZUVsZW1lbnQoXCJ0cmFja1wiLCB7IGtpbmQ6IFwiY2FwdGlvbnNcIiB9KSkpO1xuICAgICAgICB9XG4gICAgfVxuICAgIHJldHVybiAoUmVhY3QuY3JlYXRlRWxlbWVudChCb3gsIG51bGwsXG4gICAgICAgIFJlYWN0LmNyZWF0ZUVsZW1lbnQoQnV0dG9uLCB7IGFzOiBcImFcIiwgaHJlZjogcGF0aCwgbWw6IFwiZGVmYXVsdFwiLCBzaXplOiBcInNtXCIsIHJvdW5kZWQ6IHRydWUsIHRhcmdldDogXCJfYmxhbmtcIiB9LFxuICAgICAgICAgICAgUmVhY3QuY3JlYXRlRWxlbWVudChJY29uLCB7IGljb246IFwiRG9jdW1lbnREb3dubG9hZFwiLCBjb2xvcjogXCJ3aGl0ZVwiLCBtcjogXCJkZWZhdWx0XCIgfSksXG4gICAgICAgICAgICBuYW1lKSkpO1xufTtcbmNvbnN0IEZpbGUgPSAoeyB3aWR0aCwgcmVjb3JkLCBwcm9wZXJ0eSB9KSA9PiB7XG4gICAgY29uc3QgeyBjdXN0b20gfSA9IHByb3BlcnR5O1xuICAgIGxldCBwYXRoID0gZmxhdC5nZXQocmVjb3JkPy5wYXJhbXMsIGN1c3RvbS5maWxlUGF0aFByb3BlcnR5KTtcbiAgICBpZiAoIXBhdGgpIHtcbiAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgfVxuICAgIGNvbnN0IG5hbWUgPSBmbGF0LmdldChyZWNvcmQ/LnBhcmFtcywgY3VzdG9tLmZpbGVOYW1lUHJvcGVydHkgPyBjdXN0b20uZmlsZU5hbWVQcm9wZXJ0eSA6IGN1c3RvbS5rZXlQcm9wZXJ0eSk7XG4gICAgY29uc3QgbWltZVR5cGUgPSBjdXN0b20ubWltZVR5cGVQcm9wZXJ0eVxuICAgICAgICAmJiBmbGF0LmdldChyZWNvcmQ/LnBhcmFtcywgY3VzdG9tLm1pbWVUeXBlUHJvcGVydHkpO1xuICAgIGlmICghcHJvcGVydHkuY3VzdG9tLm11bHRpcGxlKSB7XG4gICAgICAgIGlmIChjdXN0b20ub3B0cyAmJiBjdXN0b20ub3B0cy5iYXNlVXJsKSB7XG4gICAgICAgICAgICBwYXRoID0gYCR7Y3VzdG9tLm9wdHMuYmFzZVVybH0vJHtuYW1lfWA7XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIChSZWFjdC5jcmVhdGVFbGVtZW50KFNpbmdsZUZpbGUsIHsgcGF0aDogcGF0aCwgbmFtZTogbmFtZSwgd2lkdGg6IHdpZHRoLCBtaW1lVHlwZTogbWltZVR5cGUgfSkpO1xuICAgIH1cbiAgICBpZiAoY3VzdG9tLm9wdHMgJiYgY3VzdG9tLm9wdHMuYmFzZVVybCkge1xuICAgICAgICBjb25zdCBiYXNlVXJsID0gY3VzdG9tLm9wdHMuYmFzZVVybCB8fCAnJztcbiAgICAgICAgcGF0aCA9IHBhdGgubWFwKChzaW5nbGVQYXRoLCBpbmRleCkgPT4gYCR7YmFzZVVybH0vJHtuYW1lW2luZGV4XX1gKTtcbiAgICB9XG4gICAgcmV0dXJuIChSZWFjdC5jcmVhdGVFbGVtZW50KFJlYWN0LkZyYWdtZW50LCBudWxsLCBwYXRoLm1hcCgoc2luZ2xlUGF0aCwgaW5kZXgpID0+IChSZWFjdC5jcmVhdGVFbGVtZW50KFNpbmdsZUZpbGUsIHsga2V5OiBzaW5nbGVQYXRoLCBwYXRoOiBzaW5nbGVQYXRoLCBuYW1lOiBuYW1lW2luZGV4XSwgd2lkdGg6IHdpZHRoLCBtaW1lVHlwZTogbWltZVR5cGVbaW5kZXhdIH0pKSkpKTtcbn07XG5leHBvcnQgZGVmYXVsdCBGaWxlO1xuIiwiaW1wb3J0IFJlYWN0IGZyb20gJ3JlYWN0JztcbmltcG9ydCBGaWxlIGZyb20gJy4vZmlsZS5qcyc7XG5jb25zdCBMaXN0ID0gKHByb3BzKSA9PiAoUmVhY3QuY3JlYXRlRWxlbWVudChGaWxlLCB7IHdpZHRoOiAxMDAsIC4uLnByb3BzIH0pKTtcbmV4cG9ydCBkZWZhdWx0IExpc3Q7XG4iLCJpbXBvcnQgeyBGb3JtR3JvdXAsIExhYmVsIH0gZnJvbSAnQGFkbWluanMvZGVzaWduLXN5c3RlbSc7XG5pbXBvcnQgeyB1c2VUcmFuc2xhdGlvbiB9IGZyb20gJ2FkbWluanMnO1xuaW1wb3J0IFJlYWN0IGZyb20gJ3JlYWN0JztcbmltcG9ydCBGaWxlIGZyb20gJy4vZmlsZS5qcyc7XG5jb25zdCBTaG93ID0gKHByb3BzKSA9PiB7XG4gICAgY29uc3QgeyBwcm9wZXJ0eSB9ID0gcHJvcHM7XG4gICAgY29uc3QgeyB0cmFuc2xhdGVQcm9wZXJ0eSB9ID0gdXNlVHJhbnNsYXRpb24oKTtcbiAgICByZXR1cm4gKFJlYWN0LmNyZWF0ZUVsZW1lbnQoRm9ybUdyb3VwLCBudWxsLFxuICAgICAgICBSZWFjdC5jcmVhdGVFbGVtZW50KExhYmVsLCBudWxsLCB0cmFuc2xhdGVQcm9wZXJ0eShwcm9wZXJ0eS5sYWJlbCwgcHJvcGVydHkucmVzb3VyY2VJZCkpLFxuICAgICAgICBSZWFjdC5jcmVhdGVFbGVtZW50KEZpbGUsIHsgd2lkdGg6IFwiMTAwJVwiLCAuLi5wcm9wcyB9KSkpO1xufTtcbmV4cG9ydCBkZWZhdWx0IFNob3c7XG4iLCJBZG1pbkpTLlVzZXJDb21wb25lbnRzID0ge31cbmltcG9ydCBEb3dubG9hZEZpbGVBdHRhY2htZW50IGZyb20gJy4uL3NyYy9hZG1pbi1jb21wb25lbnRzL0Rvd25sb2FkRmlsZUF0dGFjaG1lbnQnXG5BZG1pbkpTLlVzZXJDb21wb25lbnRzLkRvd25sb2FkRmlsZUF0dGFjaG1lbnQgPSBEb3dubG9hZEZpbGVBdHRhY2htZW50XG5pbXBvcnQgQXN5bmNSZWNvcmRBY3Rpb25Mb2FkZXIgZnJvbSAnLi4vc3JjL2FkbWluLWNvbXBvbmVudHMvQXN5bmNSZWNvcmRBY3Rpb25Mb2FkZXInXG5BZG1pbkpTLlVzZXJDb21wb25lbnRzLkFzeW5jUmVjb3JkQWN0aW9uTG9hZGVyID0gQXN5bmNSZWNvcmRBY3Rpb25Mb2FkZXJcbmltcG9ydCBQcm9maWxlRmllbGRLZXlNdWx0aVNlbGVjdCBmcm9tICcuLi9zcmMvYWRtaW4tY29tcG9uZW50cy9Qcm9maWxlRmllbGRLZXlNdWx0aVNlbGVjdCdcbkFkbWluSlMuVXNlckNvbXBvbmVudHMuUHJvZmlsZUZpZWxkS2V5TXVsdGlTZWxlY3QgPSBQcm9maWxlRmllbGRLZXlNdWx0aVNlbGVjdFxuaW1wb3J0IEZvcm1RdWVzdGlvbk9wdGlvbnNFZGl0b3IgZnJvbSAnLi4vc3JjL2FkbWluLWNvbXBvbmVudHMvRm9ybVF1ZXN0aW9uT3B0aW9uc0VkaXRvcidcbkFkbWluSlMuVXNlckNvbXBvbmVudHMuRm9ybVF1ZXN0aW9uT3B0aW9uc0VkaXRvciA9IEZvcm1RdWVzdGlvbk9wdGlvbnNFZGl0b3JcbmltcG9ydCBGb2xsb3dVcEZvcm1RdWVzdGlvbnNFZGl0b3IgZnJvbSAnLi4vc3JjL2FkbWluLWNvbXBvbmVudHMvRm9sbG93VXBGb3JtUXVlc3Rpb25zRWRpdG9yJ1xuQWRtaW5KUy5Vc2VyQ29tcG9uZW50cy5Gb2xsb3dVcEZvcm1RdWVzdGlvbnNFZGl0b3IgPSBGb2xsb3dVcEZvcm1RdWVzdGlvbnNFZGl0b3JcbmltcG9ydCBQcm9tcHREZWZpbml0aW9uRWRpdG9yIGZyb20gJy4uL3NyYy9hZG1pbi1jb21wb25lbnRzL1Byb21wdERlZmluaXRpb25FZGl0b3InXG5BZG1pbkpTLlVzZXJDb21wb25lbnRzLlByb21wdERlZmluaXRpb25FZGl0b3IgPSBQcm9tcHREZWZpbml0aW9uRWRpdG9yXG5pbXBvcnQgQnVsa1N0ZXBUZW1wZXJhdHVyZUFjdGlvbiBmcm9tICcuLi9zcmMvYWRtaW4tY29tcG9uZW50cy9CdWxrU3RlcFRlbXBlcmF0dXJlQWN0aW9uJ1xuQWRtaW5KUy5Vc2VyQ29tcG9uZW50cy5CdWxrU3RlcFRlbXBlcmF0dXJlQWN0aW9uID0gQnVsa1N0ZXBUZW1wZXJhdHVyZUFjdGlvblxuaW1wb3J0IFVwbG9hZEVkaXRDb21wb25lbnQgZnJvbSAnLi4vbm9kZV9tb2R1bGVzL0BhZG1pbmpzL3VwbG9hZC9idWlsZC9mZWF0dXJlcy91cGxvYWQtZmlsZS9jb21wb25lbnRzL1VwbG9hZEVkaXRDb21wb25lbnQnXG5BZG1pbkpTLlVzZXJDb21wb25lbnRzLlVwbG9hZEVkaXRDb21wb25lbnQgPSBVcGxvYWRFZGl0Q29tcG9uZW50XG5pbXBvcnQgVXBsb2FkTGlzdENvbXBvbmVudCBmcm9tICcuLi9ub2RlX21vZHVsZXMvQGFkbWluanMvdXBsb2FkL2J1aWxkL2ZlYXR1cmVzL3VwbG9hZC1maWxlL2NvbXBvbmVudHMvVXBsb2FkTGlzdENvbXBvbmVudCdcbkFkbWluSlMuVXNlckNvbXBvbmVudHMuVXBsb2FkTGlzdENvbXBvbmVudCA9IFVwbG9hZExpc3RDb21wb25lbnRcbmltcG9ydCBVcGxvYWRTaG93Q29tcG9uZW50IGZyb20gJy4uL25vZGVfbW9kdWxlcy9AYWRtaW5qcy91cGxvYWQvYnVpbGQvZmVhdHVyZXMvdXBsb2FkLWZpbGUvY29tcG9uZW50cy9VcGxvYWRTaG93Q29tcG9uZW50J1xuQWRtaW5KUy5Vc2VyQ29tcG9uZW50cy5VcGxvYWRTaG93Q29tcG9uZW50ID0gVXBsb2FkU2hvd0NvbXBvbmVudCJdLCJuYW1lcyI6WyJub3JtYWxpemVVcGxvYWRQYXRoIiwiZmlsZVBhdGgiLCJub3JtYWxpemVkIiwicmVwbGFjZUFsbCIsInVwbG9hZHNJbmRleCIsImluZGV4T2YiLCJzbGljZSIsInN0YXJ0c1dpdGgiLCJEb3dubG9hZEZpbGVBdHRhY2htZW50IiwicHJvcHMiLCJuYXZpZ2F0ZSIsInVzZU5hdmlnYXRlIiwiZXJyb3IiLCJzZXRFcnJvciIsInVzZVN0YXRlIiwidXNlRWZmZWN0IiwicHVibGljUGF0aCIsInJlY29yZCIsInBhcmFtcyIsInVuZGVmaW5lZCIsImZpbGVOYW1lIiwib3JpZ2luYWxOYW1lIiwicGF0aEJhc2VuYW1lIiwiZG93bmxvYWRVcmwiLCJlbmNvZGVVUklDb21wb25lbnQiLCJsaW5rIiwiZG9jdW1lbnQiLCJjcmVhdGVFbGVtZW50IiwiaHJlZiIsInNldEF0dHJpYnV0ZSIsInJlbCIsImJvZHkiLCJhcHBlbmRDaGlsZCIsImNsaWNrIiwicmVtb3ZlIiwidGltZXIiLCJ3aW5kb3ciLCJzZXRUaW1lb3V0IiwiY2xlYXJUaW1lb3V0IiwiUmVhY3QiLCJNZXNzYWdlQm94IiwidmFyaWFudCIsIm1lc3NhZ2UiLCJMb2FkZXIiLCJwYXJ0cyIsIlN0cmluZyIsInNwbGl0IiwibGVuZ3RoIiwiYXBpIiwiQXBpQ2xpZW50IiwiTE9BRElOR19DT1BZIiwiZ2VuZXJhdGVJbnNpZ2h0IiwidGl0bGUiLCJoaW50IiwiZ2VuZXJhdGVJbmR1c3RyeUluc2lnaHQiLCJBc3luY1JlY29yZEFjdGlvbkxvYWRlciIsImFjdGlvbiIsInJlc291cmNlIiwiYWRkTm90aWNlIiwidXNlTm90aWNlIiwic3RhcnRlZFJlZiIsInVzZVJlZiIsImNvcHkiLCJuYW1lIiwiY3VycmVudCIsImNhbmNlbGxlZCIsInJ1biIsInJlc3BvbnNlIiwicmVjb3JkQWN0aW9uIiwicmVzb3VyY2VJZCIsImlkIiwicmVjb3JkSWQiLCJhY3Rpb25OYW1lIiwibWV0aG9kIiwibm90aWNlIiwicmVkaXJlY3RVcmwiLCJkYXRhIiwiZXJyIiwiY29uc29sZSIsInR5cGUiLCJCb3giLCJwIiwiZmxleCIsImFsaWduSXRlbXMiLCJqdXN0aWZ5Q29udGVudCIsImZsZXhEaXJlY3Rpb24iLCJtaW5IZWlnaHQiLCJJY29uIiwiaWNvbiIsInNwaW4iLCJzaXplIiwiSDMiLCJtdCIsIlRleHQiLCJvcGFjaXR5Iiwibm9ybWFsaXplU2NhbGFyIiwicmF3IiwidHJpbW1lZCIsInRyaW0iLCJwYXJzZWQiLCJKU09OIiwicGFyc2UiLCJBcnJheSIsImlzQXJyYXkiLCJtYXAiLCJpdGVtIiwiZmlsdGVyIiwiQm9vbGVhbiIsIk9iamVjdCIsInZhbHVlcyIsImdldFNlbGVjdGVkRnJvbVJlY29yZFBhcmFtcyIsInBhdGgiLCJkaXJlY3QiLCJTZXQiLCJmbGF0UHJlZml4IiwiZnJvbUZsYXQiLCJrZXlzIiwia2V5Iiwic29ydCIsImxlZnQiLCJyaWdodCIsImxlZnRJbmRleCIsIk51bWJlciIsInJpZ2h0SW5kZXgiLCJQcm9maWxlRmllbGRLZXlNdWx0aVNlbGVjdCIsInByb3BlcnR5Iiwib25DaGFuZ2UiLCJwcm9wZXJ0eVBhdGgiLCJvcHRpb25zIiwiYXZhaWxhYmxlVmFsdWVzIiwiZXJyb3JzIiwic2VsZWN0ZWRLZXlzIiwic2V0U2VsZWN0ZWRLZXlzIiwic2VsZWN0ZWRTZXQiLCJhcHBseVNlbGVjdGlvbiIsInVzZUNhbGxiYWNrIiwibmV4dEtleXMiLCJ1bmlxdWUiLCJoYW5kbGVUb2dnbGUiLCJ2YWx1ZSIsIm5leHQiLCJoYXMiLCJGb3JtR3JvdXAiLCJMYWJlbCIsInJlcXVpcmVkIiwiaXNSZXF1aXJlZCIsIm1iIiwiY29sb3IiLCJtYXhIZWlnaHQiLCJvdmVyZmxvd1kiLCJib3JkZXIiLCJib3JkZXJSYWRpdXMiLCJvcHRpb24iLCJpbnB1dElkIiwiY2hlY2tlZCIsImh0bWxGb3IiLCJzdHlsZSIsImN1cnNvciIsImRpc3BsYXkiLCJnYXAiLCJtYXJnaW5Ub3AiLCJmbGV4U2hyaW5rIiwiYXMiLCJsYWJlbCIsIkZvcm1NZXNzYWdlIiwiQ0hPSUNFX1RZUEVTIiwiU0NPUkVfT1BUSU9OUyIsImVtcHR5Um93Iiwib3JkZXIiLCJzY29yZSIsInBhcnNlT3B0aW9uc0pzb24iLCJub3JtYWxpemVSb3dzIiwicm93cyIsInJvdyIsImluZGV4IiwiRm9ybVF1ZXN0aW9uT3B0aW9uc0VkaXRvciIsInF1ZXN0aW9uVHlwZSIsImlzU2NvcmVkIiwid2VpZ2h0UmF3Iiwid2VpZ2h0IiwiaGFzV2VpZ2h0IiwicmVxdWlyZXNTY29yZSIsImlzQ2hvaWNlVHlwZSIsInNldFJvd3MiLCJwdXNoVG9Gb3JtIiwibmV4dFJvd3MiLCJzdHJpbmdpZnkiLCJoYW5kbGVGaWVsZENoYW5nZSIsImZpZWxkIiwiaSIsImhhbmRsZUFkZFJvdyIsImhhbmRsZVJlbW92ZVJvdyIsIl8iLCJ1c2VNZW1vIiwicGIiLCJib3JkZXJCb3R0b20iLCJmbGV4V3JhcCIsIm1pbldpZHRoIiwiSW5wdXQiLCJlIiwidGFyZ2V0Iiwid2lkdGgiLCJTZWxlY3QiLCJmaW5kIiwib3B0Iiwic2VsZWN0ZWQiLCJCdXR0b24iLCJvbkNsaWNrIiwiREVGQVVMVF9UWVBFX09QVElPTlMiLCJlbXB0eU9wdGlvbiIsImVtcHR5UXVlc3Rpb24iLCJwYXJzZVF1ZXN0aW9uc0pzb24iLCJub3JtYWxpemVRdWVzdGlvbnMiLCJxdWVzdGlvbnMiLCJxdWVzdGlvbiIsIkZvbGxvd1VwRm9ybVF1ZXN0aW9uc0VkaXRvciIsInR5cGVPcHRpb25zIiwic2V0UXVlc3Rpb25zIiwibmV4dFF1ZXN0aW9ucyIsInVwZGF0ZVF1ZXN0aW9uIiwicGF0Y2giLCJoYW5kbGVBZGRRdWVzdGlvbiIsImhhbmRsZVJlbW92ZVF1ZXN0aW9uIiwidXBkYXRlT3B0aW9uIiwicXVlc3Rpb25JbmRleCIsIm9wdGlvbkluZGV4IiwiYWRkT3B0aW9uIiwicmVtb3ZlT3B0aW9uIiwiaXNDaG9pY2UiLCJzZWxlY3RlZFR5cGUiLCJmb250V2VpZ2h0IiwicHQiLCJDaGVja0JveCIsIm1sIiwicGwiLCJib3JkZXJMZWZ0IiwicGxhY2Vob2xkZXIiLCJTVEFUVVNfT1BUSU9OUyIsImVtcHR5U2VnbWVudCIsImRlc2NyaXB0aW9uIiwiY29udGVudCIsInRlbXBlcmF0dXJlIiwicGFyc2VFZGl0b3JKc29uIiwic3RhdHVzIiwic2VnbWVudHMiLCJQcm9tcHREZWZpbml0aW9uRWRpdG9yIiwiaW5pdGlhbCIsInNldFN0YXR1cyIsInNldFNlZ21lbnRzIiwibmV4dFN0YXR1cyIsIm5leHRTZWdtZW50cyIsInVwZGF0ZVNlZ21lbnQiLCJzZWdtZW50IiwiYWRkU2VnbWVudCIsInJlbW92ZVNlZ21lbnQiLCJzZWxlY3RlZFN0YXR1cyIsIm1pbiIsIm1heCIsInN0ZXAiLCJUZXh0QXJlYSIsInJlYWRUZW1wZXJhdHVyZU1hcCIsInByb21wdFN0ZXBUZW1wZXJhdHVyZXMiLCJCdWxrU3RlcFRlbXBlcmF0dXJlQWN0aW9uIiwicmVjb3JkcyIsInN0ZXBOdW1iZXIiLCJzZXRTdGVwTnVtYmVyIiwic2V0VGVtcGVyYXR1cmUiLCJzdWJtaXR0aW5nIiwic2V0U3VibWl0dGluZyIsInNlbGVjdGVkQ291bnQiLCJtZXJnZWRUZW1wZXJhdHVyZU1hcCIsInJlZHVjZSIsImFjYyIsImVudHJpZXMiLCJwYXJzZUludCIsImhhbmRsZVN1Ym1pdCIsImV2ZW50IiwicHJldmVudERlZmF1bHQiLCJyZWNvcmRJZHMiLCJmb3JtQm9keSIsIlVSTFNlYXJjaFBhcmFtcyIsInNldCIsImJ1bGtBY3Rpb24iLCJzdGVwSGludCIsIm9uU3VibWl0IiwiZGlzYWJsZWQiLCJ1c2VUcmFuc2xhdGlvbiIsImZsYXQiLCJEcm9wWm9uZSIsIkRyb3Bab25lSXRlbSIsIkFkbWluSlMiLCJVc2VyQ29tcG9uZW50cyIsIlVwbG9hZEVkaXRDb21wb25lbnQiLCJVcGxvYWRMaXN0Q29tcG9uZW50IiwiVXBsb2FkU2hvd0NvbXBvbmVudCJdLCJtYXBwaW5ncyI6Ijs7Ozs7OztFQUlBLE1BQU1BLG1CQUFtQixHQUFJQyxRQUFRLElBQUs7RUFDeEMsRUFBQSxJQUFJLENBQUNBLFFBQVEsSUFBSSxPQUFPQSxRQUFRLEtBQUssUUFBUSxFQUFFO0VBQzdDLElBQUEsT0FBTyxJQUFJO0VBQ2IsRUFBQTtJQUVBLE1BQU1DLFVBQVUsR0FBR0QsUUFBUSxDQUFDRSxVQUFVLENBQUMsSUFBSSxFQUFFLEdBQUcsQ0FBQztFQUNqRCxFQUFBLE1BQU1DLFlBQVksR0FBR0YsVUFBVSxDQUFDRyxPQUFPLENBQUMsVUFBVSxDQUFDO0VBRW5ELEVBQUEsSUFBSUQsWUFBWSxLQUFLLEVBQUUsRUFBRTtFQUN2QixJQUFBLE9BQU8sSUFBSUYsVUFBVSxDQUFDSSxLQUFLLENBQUNGLFlBQVksQ0FBQyxDQUFBLENBQUU7RUFDN0MsRUFBQTtJQUVBLE9BQU9GLFVBQVUsQ0FBQ0ssVUFBVSxDQUFDLEdBQUcsQ0FBQyxHQUFHTCxVQUFVLEdBQUcsQ0FBQSxDQUFBLEVBQUlBLFVBQVUsQ0FBQSxDQUFFO0VBQ25FLENBQUM7RUFFRCxNQUFNTSxzQkFBc0IsR0FBSUMsS0FBSyxJQUFLO0VBQ3hDLEVBQUEsTUFBTUMsUUFBUSxHQUFHQyx1QkFBVyxFQUFFO0lBQzlCLE1BQU0sQ0FBQ0MsS0FBSyxFQUFFQyxRQUFRLENBQUMsR0FBR0MsY0FBUSxDQUFDLElBQUksQ0FBQztFQUV4Q0MsRUFBQUEsZUFBUyxDQUFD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QUFDLENBQUMsQ0FBQyxDQUFDO0VBQzVOLENBQUM7O0VDekNELE1BQU0sSUFBSSxHQUFHLENBQUMsS0FBSyxNQUFNQSxzQkFBSyxDQUFDLGFBQWEsQ0FBQyxJQUFJLEVBQUUsRUFBRSxLQUFLLEVBQUUsR0FBRyxFQUFFLEdBQUcsS0FBSyxFQUFFLENBQUMsQ0FBQzs7RUNFN0UsTUFBTSxJQUFJLEdBQUcsQ0FBQyxLQUFLLEtBQUs7RUFDeEIsSUFBSSxNQUFNLEVBQUUsUUFBUSxFQUFFLEdBQUcsS0FBSztFQUM5QixJQUFJLE1BQU0sRUFBRSxpQkFBaUIsRUFBRSxHQUFHdVAsc0JBQWMsRUFBRTtFQUNsRCxJQUFJLFFBQVF2UCxzQkFBSyxDQUFDLGFBQWEsQ0FBQ3VHLHNCQUFTLEVBQUUsSUFBSTtFQUMvQyxRQUFRdkcsc0JBQUssQ0FBQyxhQUFhLENBQUN3RyxrQkFBSyxFQUFFLElBQUksRUFBRSxpQkFBaUIsQ0FBQyxRQUFRLENBQUMsS0FBSyxFQUFFLFFBQVEsQ0FBQyxVQUFVLENBQUMsQ0FBQztFQUNoRyxRQUFReEcsc0JBQUssQ0FBQyxhQUFhLENBQUMsSUFBSSxFQUFFLEVBQUUsS0FBSyxFQUFFLE1BQU0sRUFBRSxHQUFHLEtBQUssRUFBRSxDQUFDLENBQUM7RUFDL0QsQ0FBQzs7RUNWRDJQLE9BQU8sQ0FBQ0MsY0FBYyxHQUFHLEVBQUU7RUFFM0JELE9BQU8sQ0FBQ0MsY0FBYyxDQUFDM1Isc0JBQXNCLEdBQUdBLHNCQUFzQjtFQUV0RTBSLE9BQU8sQ0FBQ0MsY0FBYyxDQUFDNU8sdUJBQXVCLEdBQUdBLHVCQUF1QjtFQUV4RTJPLE9BQU8sQ0FBQ0MsY0FBYyxDQUFDdkssMEJBQTBCLEdBQUdBLDBCQUEwQjtFQUU5RXNLLE9BQU8sQ0FBQ0MsY0FBYyxDQUFDcEgseUJBQXlCLEdBQUdBLHlCQUF5QjtFQUU1RW1ILE9BQU8sQ0FBQ0MsY0FBYyxDQUFDNUUsMkJBQTJCLEdBQUdBLDJCQUEyQjtFQUVoRjJFLE9BQU8sQ0FBQ0MsY0FBYyxDQUFDOUMsc0JBQXNCLEdBQUdBLHNCQUFzQjtFQUV0RTZDLE9BQU8sQ0FBQ0MsY0FBYyxDQUFDN0IseUJBQXlCLEdBQUdBLHlCQUF5QjtFQUU1RTRCLE9BQU8sQ0FBQ0MsY0FBYyxDQUFDQyxtQkFBbUIsR0FBR0EsSUFBbUI7RUFFaEVGLE9BQU8sQ0FBQ0MsY0FBYyxDQUFDRSxtQkFBbUIsR0FBR0EsSUFBbUI7RUFFaEVILE9BQU8sQ0FBQ0MsY0FBYyxDQUFDRyxtQkFBbUIsR0FBR0EsSUFBbUI7Ozs7OzsiLCJ4X2dvb2dsZV9pZ25vcmVMaXN0IjpbNyw4LDksMTAsMTFdfQ==
