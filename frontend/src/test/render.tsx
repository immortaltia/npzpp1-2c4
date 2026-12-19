import { ReactElement, ReactNode } from "react";
import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true };

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

interface Options {
  path?: string;
  route?: string;
  chrome?: ReactNode;
}

export function renderWithRouter(ui: ReactElement, options: Options = {}) {
  const { path = "/", route = "/", chrome } = options;
  return render(
    <MemoryRouter initialEntries={[route]} future={FUTURE}>
      {chrome}
      <Routes>
        <Route path={path} element={ui} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
}
