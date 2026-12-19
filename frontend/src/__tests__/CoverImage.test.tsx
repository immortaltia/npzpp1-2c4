import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CoverImage } from "../components/CoverImage";

describe("CoverImage", () => {
  it("renders nothing without a source", () => {
    const { container, rerender } = render(<CoverImage src={null} className="cover" />);
    expect(container).toBeEmptyDOMElement();

    rerender(<CoverImage src={undefined} className="cover" />);
    expect(container).toBeEmptyDOMElement();

    rerender(<CoverImage src="" className="cover" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a decorative lazy image that does not leak the referrer", () => {
    const { container } = render(<CoverImage src="https://img.example.com/a.png" className="cover" />);
    const img = container.querySelector("img");

    expect(img).toHaveAttribute("src", "https://img.example.com/a.png");
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(img).toHaveClass("cover");
  });

  it("disappears when the image fails to load", () => {
    const { container } = render(<CoverImage src="https://img.example.com/broken.png" className="cover" />);

    fireEvent.error(container.querySelector("img")!);

    expect(container.querySelector("img")).toBeNull();
  });

  it("shows a different image after a failed one", () => {
    const { container, rerender } = render(<CoverImage src="https://img.example.com/broken.png" className="cover" />);
    fireEvent.error(container.querySelector("img")!);

    rerender(<CoverImage src="https://img.example.com/ok.png" className="cover" />);

    expect(container.querySelector("img")).toHaveAttribute("src", "https://img.example.com/ok.png");
  });
});
