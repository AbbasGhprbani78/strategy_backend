import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  FormGroup,
  Input,
  Label,
  MessageBox,
  Text,
} from "@adminjs/design-system";
import { ApiClient, useNotice } from "adminjs";
import { useNavigate } from "react-router";

const api = new ApiClient();

const readTemperatureMap = (record) =>
  record?.params?.promptStepTemperatures ?? {};

const BulkStepTemperatureAction = (props) => {
  const { action, resource, records } = props;
  const addNotice = useNotice();
  const navigate = useNavigate();
  const [stepNumber, setStepNumber] = useState("1");
  const [temperature, setTemperature] = useState("0.7");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const selectedCount = records?.length ?? 0;

  const mergedTemperatureMap = useMemo(() => {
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

  useEffect(() => {
    const step = String(parseInt(stepNumber, 10) || 1);
    const current = mergedTemperatureMap[step];
    if (current != null && selectedCount > 0) {
      setTemperature(String(current));
    }
  }, [mergedTemperatureMap, stepNumber, selectedCount]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    const recordIds = (records ?? [])
      .map((record) => record?.id ?? record?.params?.id)
      .filter(Boolean);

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
          temperature: String(temperature),
        },
        data: formBody,
      });

      const { notice, redirectUrl } = response.data ?? {};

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
        type: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const stepHint =
    selectedCount === 1 && mergedTemperatureMap[String(stepNumber)] != null
      ? `مقدار فعلی بخش ${stepNumber} در پرامپت: ${mergedTemperatureMap[String(stepNumber)]}`
      : selectedCount > 1 &&
          mergedTemperatureMap[String(stepNumber)] === null
        ? "تحلیل‌های انتخاب‌شده برای این بخش temperature متفاوت دارند."
        : null;

  return (
    <Box variant="white" p="xxl">
      <Text mb="lg" fontWeight="bold">
        تنظیم temperature بخش پرامپت (گروهی)
      </Text>
      <Text mb="xl" size="sm" color="grey60">
        {selectedCount} تحلیل انتخاب شده. پس از اعمال، در «تعریف پرامپت» همان
        بخش به‌روز می‌شود.
      </Text>

      {error ? (
        <MessageBox mb="lg" variant="danger" message={error} />
      ) : null}

      {stepHint ? (
        <MessageBox mb="lg" variant="info" message={stepHint} />
      ) : null}

      <form onSubmit={handleSubmit}>
        <FormGroup>
          <Label required>شماره بخش (۱، ۲، ۳، …)</Label>
          <Input
            type="number"
            min={1}
            step={1}
            value={stepNumber}
            onChange={(e) => setStepNumber(e.target.value)}
            required
          />
        </FormGroup>

        <FormGroup>
          <Label required>Temperature (۰.۱ تا ۱)</Label>
          <Input
            type="number"
            min={0.1}
            max={1}
            step={0.1}
            value={temperature}
            onChange={(e) => setTemperature(e.target.value)}
            required
          />
        </FormGroup>

        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? "در حال اعمال…" : "اعمال برای تحلیل‌های انتخاب‌شده"}
        </Button>
      </form>
    </Box>
  );
};

export default BulkStepTemperatureAction;
